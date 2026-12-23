import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { and, desc, eq, gte, lte, ne, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  orderItems,
  orders,
  products,
  productVariants,
  users,
} from '../../src/db/schema.ts';
import { formatINR, paiseToRupees } from '../../shared/pricing.ts';
import { safeCellForSpreadsheet } from '../utils/crypto.ts';

export async function getSalesReportData(params: {
  range: 'daily' | 'weekly' | 'monthly';
  from?: Date;
  to?: Date;
}) {
  const now = new Date();
  const defaultDays = params.range === 'daily' ? 14 : params.range === 'weekly' ? 84 : 365;
  const fromDate = params.from ?? new Date(now.getTime() - defaultDays * 24 * 60 * 60 * 1000);
  const toDate = params.to ?? now;

  const bucketExpr =
    params.range === 'daily'
      ? sql<string>`to_char(${orders.createdAt}, 'YYYY-MM-DD')`
      : params.range === 'weekly'
        ? sql<string>`to_char(date_trunc('week', ${orders.createdAt}), 'YYYY-MM-DD')`
        : sql<string>`to_char(date_trunc('month', ${orders.createdAt}), 'YYYY-MM')`;

  const timeSeries = await db
    .select({
      period: bucketExpr,
      orderCount: sql<number>`count(*)::int`,
      revenuePaise: sql<number>`coalesce(sum(${orders.grandTotalPaise}), 0)::int`,
    })
    .from(orders)
    .where(
      and(
        gte(orders.createdAt, fromDate),
        lte(orders.createdAt, toDate),
        ne(orders.orderStatus, 'CANCELLED'),
        ne(orders.orderStatus, 'PENDING_PAYMENT'),
      ),
    )
    .groupBy(bucketExpr)
    .orderBy(bucketExpr);

  const [totals] = await db
    .select({
      totalOrders: sql<number>`count(*)::int`,
      totalRevenuePaise: sql<number>`coalesce(sum(${orders.grandTotalPaise}), 0)::int`,
      avgOrderPaise: sql<number>`coalesce(round(avg(${orders.grandTotalPaise})), 0)::int`,
    })
    .from(orders)
    .where(
      and(
        gte(orders.createdAt, fromDate),
        lte(orders.createdAt, toDate),
        ne(orders.orderStatus, 'CANCELLED'),
        ne(orders.orderStatus, 'PENDING_PAYMENT'),
      ),
    );

  const bestSellers = await db
    .select({
      productId: orderItems.productId,
      productName: orderItems.productNameSnapshot,
      categoryName: orderItems.categoryNameSnapshot,
      unitsSold: sql<number>`sum(${orderItems.quantity})::int`,
      revenuePaise: sql<number>`sum(${orderItems.lineTotalPaise})::int`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(
      and(
        gte(orders.createdAt, fromDate),
        lte(orders.createdAt, toDate),
        ne(orders.orderStatus, 'CANCELLED'),
        ne(orders.orderStatus, 'PENDING_PAYMENT'),
      ),
    )
    .groupBy(orderItems.productId, orderItems.productNameSnapshot, orderItems.categoryNameSnapshot)
    .orderBy(desc(sql`sum(${orderItems.quantity})`))
    .limit(10);

  const byCategory = await db
    .select({
      categoryName: orderItems.categoryNameSnapshot,
      unitsSold: sql<number>`sum(${orderItems.quantity})::int`,
      revenuePaise: sql<number>`sum(${orderItems.lineTotalPaise})::int`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(
      and(
        gte(orders.createdAt, fromDate),
        lte(orders.createdAt, toDate),
        ne(orders.orderStatus, 'CANCELLED'),
        ne(orders.orderStatus, 'PENDING_PAYMENT'),
      ),
    )
    .groupBy(orderItems.categoryNameSnapshot)
    .orderBy(desc(sql`sum(${orderItems.lineTotalPaise})`));

  const lowStock = await db
    .select({
      variantId: productVariants.id,
      sku: productVariants.sku,
      productName: products.name,
      variantLabel: productVariants.label,
      stockQty: productVariants.stockQty,
      lowStockThreshold: productVariants.lowStockThreshold,
      sellingPricePaise: productVariants.sellingPricePaise,
    })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .where(
      and(
        eq(productVariants.isActive, true),
        sql`${productVariants.stockQty} <= ${productVariants.lowStockThreshold}`,
      ),
    )
    .orderBy(productVariants.stockQty);

  const [{ customerCount }] = await db
    .select({ customerCount: sql<number>`count(*)::int` })
    .from(users)
    .where(
      sql`NOT EXISTS (
        SELECT 1 FROM user_roles ur
        INNER JOIN roles r ON r.id = ur.role_id
        WHERE ur.user_id = ${users.id}
          AND r.code IN ('OWNER_ADMIN', 'STAFF_MANAGER')
      )`,
    );

  const orderStatusCounts = await db
    .select({
      status: orders.orderStatus,
      count: sql<number>`count(*)::int`,
    })
    .from(orders)
    .groupBy(orders.orderStatus);

  const paymentBreakdown = await db
    .select({
      method: orders.paymentMethod,
      count: sql<number>`count(*)::int`,
      revenuePaise: sql<number>`coalesce(sum(${orders.grandTotalPaise}), 0)::int`,
    })
    .from(orders)
    .where(and(ne(orders.orderStatus, 'CANCELLED'), ne(orders.orderStatus, 'PENDING_PAYMENT')))
    .groupBy(orders.paymentMethod);

  return {
    range: params.range,
    from: fromDate.toISOString(),
    to: toDate.toISOString(),
    totals: totals ?? { totalOrders: 0, totalRevenuePaise: 0, avgOrderPaise: 0 },
    customerCount,
    timeSeries,
    bestSellers,
    byCategory,
    lowStock,
    orderStatusCounts,
    paymentBreakdown,
  };
}

export async function generateSalesExcelBuffer(data: Awaited<ReturnType<typeof getSalesReportData>>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'YelloMart Operations';
  wb.created = new Date();

  const summary = wb.addWorksheet('Summary');
  summary.columns = [
    { header: 'Metric', key: 'metric', width: 28 },
    { header: 'Value', key: 'value', width: 24 },
  ];
  summary.addRows([
    { metric: 'Report Range', value: safeCellForSpreadsheet(data.range.toUpperCase()) },
    { metric: 'From Date', value: safeCellForSpreadsheet(data.from.slice(0, 10)) },
    { metric: 'To Date', value: safeCellForSpreadsheet(data.to.slice(0, 10)) },
    { metric: 'Total Orders', value: data.totals.totalOrders },
    { metric: 'Total Revenue (INR)', value: paiseToRupees(data.totals.totalRevenuePaise) },
    { metric: 'Average Order Value (INR)', value: paiseToRupees(data.totals.avgOrderPaise) },
    { metric: 'Registered Customers', value: data.customerCount },
    { metric: 'Low Stock Variants', value: data.lowStock.length },
  ]);

  const seriesSheet = wb.addWorksheet('Sales Timeline');
  seriesSheet.columns = [
    { header: 'Period', key: 'period', width: 18 },
    { header: 'Orders', key: 'orders', width: 12 },
    { header: 'Revenue (INR)', key: 'revenue', width: 18 },
  ];
  for (const row of data.timeSeries) {
    seriesSheet.addRow({
      period: safeCellForSpreadsheet(row.period),
      orders: row.orderCount,
      revenue: paiseToRupees(row.revenuePaise),
    });
  }

  const bestSheet = wb.addWorksheet('Best Sellers');
  bestSheet.columns = [
    { header: 'Product', key: 'product', width: 32 },
    { header: 'Category', key: 'category', width: 20 },
    { header: 'Units Sold', key: 'units', width: 14 },
    { header: 'Revenue (INR)', key: 'revenue', width: 18 },
  ];
  for (const row of data.bestSellers) {
    bestSheet.addRow({
      product: safeCellForSpreadsheet(row.productName),
      category: safeCellForSpreadsheet(row.categoryName),
      units: row.unitsSold,
      revenue: paiseToRupees(row.revenuePaise),
    });
  }

  const stockSheet = wb.addWorksheet('Low Stock');
  stockSheet.columns = [
    { header: 'SKU', key: 'sku', width: 18 },
    { header: 'Product', key: 'product', width: 32 },
    { header: 'Variant', key: 'variant', width: 16 },
    { header: 'Current Stock', key: 'stock', width: 14 },
    { header: 'Threshold', key: 'threshold', width: 12 },
  ];
  for (const row of data.lowStock) {
    stockSheet.addRow({
      sku: safeCellForSpreadsheet(row.sku),
      product: safeCellForSpreadsheet(row.productName),
      variant: safeCellForSpreadsheet(row.variantLabel),
      stock: row.stockQty,
      threshold: row.lowStockThreshold,
    });
  }

  const arrBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrBuf);
}

export function generateSalesPdfBuffer(data: Awaited<ReturnType<typeof getSalesReportData>>): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(20).fillColor('#171717').text('YelloMart Sales Report');
    doc.fontSize(10).fillColor('#737373').text(
      `Period: ${data.from.slice(0, 10)} to ${data.to.slice(0, 10)} (${data.range})`,
    );
    doc.moveDown();

    doc.fontSize(12).fillColor('#171717').text('Summary');
    doc.fontSize(10).fillColor('#262626');
    doc.text(`Total Orders: ${data.totals.totalOrders}`);
    doc.text(`Total Revenue: ${formatINR(data.totals.totalRevenuePaise)}`);
    doc.text(`Average Order Value: ${formatINR(data.totals.avgOrderPaise)}`);
    doc.text(`Low-Stock Alerts: ${data.lowStock.length}`);
    doc.moveDown();

    doc.fontSize(12).fillColor('#171717').text('Best-Selling Products');
    doc.fontSize(9).fillColor('#262626');
    if (data.bestSellers.length === 0) {
      doc.text('No sales recorded in this date range.');
    } else {
      for (const b of data.bestSellers) {
        doc.text(`${b.productName} (${b.categoryName}) — ${b.unitsSold} units — ${formatINR(b.revenuePaise)}`);
      }
    }
    doc.moveDown();

    doc.fontSize(12).fillColor('#171717').text('Low-Stock Variants');
    doc.fontSize(9).fillColor('#262626');
    if (data.lowStock.length === 0) {
      doc.text('All active variants are adequately stocked.');
    } else {
      for (const s of data.lowStock) {
        doc.text(`${s.sku} | ${s.productName} (${s.variantLabel}) — ${s.stockQty} left (threshold ${s.lowStockThreshold})`);
      }
    }

    doc.end();
  });
}

export function generateInvoicePdfBuffer(order: {
  orderNumber: string;
  createdAt: Date;
  paymentMethod: string;
  paymentStatus: string;
  orderStatus: string;
  subtotalMrpPaise: number;
  subtotalSellingPaise: number;
  productDiscountPaise: number;
  couponCodeSnapshot: string | null;
  couponDiscountPaise: number;
  deliveryFeePaise: number;
  grandTotalPaise: number;
  customerSnapshot: { name: string; email: string; phone?: string | null };
  shippingAddressSnapshot: {
    label: string;
    recipientName: string;
    phone: string;
    line1: string;
    line2?: string | null;
    city: string;
    state: string;
    postalCode: string;
  };
  items: Array<{
    productNameSnapshot: string;
    variantLabelSnapshot: string;
    skuSnapshot: string;
    unitPricePaiseSnapshot: number;
    quantity: number;
    lineTotalPaise: number;
  }>;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(22).fillColor('#171717').text('YelloMart');
    doc.fontSize(10).fillColor('#737373').text(`Tax / Order Invoice · ${order.orderNumber}`);
    doc.text(`Date: ${new Date(order.createdAt).toLocaleString('en-IN')}`);
    doc.moveDown();

    doc.fontSize(11).fillColor('#171717').text('Bill / Deliver To:');
    doc.fontSize(10).fillColor('#262626');
    doc.text(order.shippingAddressSnapshot.recipientName);
    doc.text(`${order.shippingAddressSnapshot.line1}${order.shippingAddressSnapshot.line2 ? `, ${order.shippingAddressSnapshot.line2}` : ''}`);
    doc.text(`${order.shippingAddressSnapshot.city}, ${order.shippingAddressSnapshot.state} - ${order.shippingAddressSnapshot.postalCode}`);
    doc.text(`Phone: ${order.shippingAddressSnapshot.phone}`);
    doc.moveDown();

    doc.fontSize(11).fillColor('#171717').text('Items');
    doc.moveDown(0.3);
    doc.fontSize(9).fillColor('#262626');
    for (const item of order.items) {
      doc.text(
        `${item.productNameSnapshot} (${item.variantLabelSnapshot}) [${item.skuSnapshot}]  ×${item.quantity}  @ ${formatINR(item.unitPricePaiseSnapshot)}  =  ${formatINR(item.lineTotalPaise)}`,
      );
    }
    doc.moveDown();

    doc.fontSize(10).fillColor('#262626');
    doc.text(`Subtotal (Selling Price): ${formatINR(order.subtotalSellingPaise)}`);
    if (order.productDiscountPaise > 0) {
      doc.text(`Savings vs MRP: -${formatINR(order.productDiscountPaise)}`);
    }
    if (order.couponDiscountPaise > 0) {
      doc.text(`Coupon (${order.couponCodeSnapshot ?? ''}): -${formatINR(order.couponDiscountPaise)}`);
    }
    doc.text(`Delivery Fee: ${order.deliveryFeePaise === 0 ? 'FREE' : formatINR(order.deliveryFeePaise)}`);
    doc.moveDown(0.3);
    doc.fontSize(13).fillColor('#171717').text(`Grand Total: ${formatINR(order.grandTotalPaise)}`);
    doc.moveDown(0.5);
    doc.fontSize(9).fillColor('#737373').text(`Payment Method: ${order.paymentMethod} · Payment Status: ${order.paymentStatus} · Order Status: ${order.orderStatus}`);

    doc.end();
  });
}
