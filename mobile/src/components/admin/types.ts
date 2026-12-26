// Response shapes of the /api/v1/admin endpoints, verified against the local API with demo data.
import type { OrderRecord } from '../../lib/types';
import type { OrderStatus } from '../../shared/constants';

export type { OrderRecord };

export interface TimePoint { period: string; orderCount: number; revenuePaise: number }
export interface BestSeller { productId: string; productName: string; categoryName: string; unitsSold: number; revenuePaise: number }
export interface CategorySales { categoryName: string; unitsSold: number; revenuePaise: number }
export interface LowStockRow { variantId: string; sku: string; productName: string; variantLabel: string; stockQty: number; lowStockThreshold: number; sellingPricePaise?: number }
export interface ActivityRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  actorName: string | null;
  actorEmail?: string | null;
  beforeJson?: unknown;
  afterJson?: unknown;
}

export interface Overview {
  totals: { totalOrders: number; totalRevenuePaise: number; avgOrderPaise: number };
  customerCount: number;
  lowStockCount: number;
  totalProductsCount: number;
  totalVariantsCount: number;
  activeCouponsCount: number;
  timeSeries: TimePoint[];
  bestSellers: BestSeller[];
  byCategory: CategorySales[];
  lowStock: LowStockRow[];
  orderStatusCounts: { status: string; count: number }[];
  paymentBreakdown: { method: string; count: number; revenuePaise: number }[];
  recentOrders: OrderRecord[];
  recentActivity: ActivityRow[];
  driverStats: { total: number; available: number; onDelivery: number; offDuty: number };
  supportStats: { total: number; open: number; resolved: number; refunds: number; complaints: number; queries: number; totalRefundedPaise: number };
  integrations: { razorpayConfigured: boolean; whatsappMode: string; whatsappLiveConfigured: boolean };
}

export type SalesReport = Pick<Overview, 'totals' | 'customerCount' | 'timeSeries' | 'bestSellers' | 'byCategory' | 'lowStock' | 'orderStatusCounts' | 'paymentBreakdown'> & {
  range: string;
  from: string;
  to: string;
};

export type SlaState = 'ON_TIME' | 'AT_RISK' | 'BREACHED' | 'SCHEDULED';
export interface QueueItem {
  id: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  paymentMethod: string;
  grandTotalPaise: number;
  customerName: string;
  customerPhone: string;
  city: string;
  deliverySlot: string;
  customerNote: string | null;
  createdAt: string;
  ageMinutes: number;
  slaState: SlaState;
  slotDate?: string | null;
  assignedDriverId: string | null;
  assignedDriver: { id: string; fullName: string; vehicleNumber: string } | null;
  items: { id: string; variantId: string; productName: string; variantLabel: string; sku: string; quantity: number; binLocation: string | null; stockQty: number | null }[];
}

export type DriverStatus = 'AVAILABLE' | 'ON_DELIVERY' | 'OFF_DUTY';
export type VehicleType = 'EV_SCOOTER' | 'BIKE' | 'VAN';
export interface Driver {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  vehicleType: VehicleType;
  vehicleNumber: string;
  zone: string;
  status: DriverStatus;
  isActive: boolean;
  completedDeliveries: number;
  ratingTenths: number;
  joinedAt?: string;
  activeOrderCount?: number;
}

export interface Fulfillment {
  queue: QueueItem[];
  drivers: Driver[];
  counts: { placed: number; confirmed: number; packed: number; outForDelivery: number; atRiskOrBreached: number };
}

export interface AdminVariant {
  id: string;
  productId: string;
  sku: string;
  label: string;
  mrpPaise: number;
  sellingPricePaise: number;
  stockQty: number;
  lowStockThreshold: number;
  binLocation: string | null;
  gstRatePercent: number;
  costPricePaise: number | null;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  discountPercent?: number;
}
export interface AdminProduct {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  description: string;
  benefits: string[] | null;
  searchKeywords: string | null;
  isFeatured: boolean;
  isActive: boolean;
  soldCount: number;
  imageUrl: string | null;
  variants: AdminVariant[];
}

export interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

export interface CustomerRow { id: string; fullName: string; email: string; phone: string | null; createdAt: string; orderCount: number; totalSpentPaise: number }

export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'REFUNDED' | 'CLOSED';
export type TicketPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
export interface Ticket {
  id: string;
  ticketNumber: string;
  userId: string | null;
  orderId: string | null;
  orderNumber: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  type: string;
  topic: string;
  resolution: string | null;
  refundAmountPaise: number | null;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  adminNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
}
export interface SupportData {
  tickets: Ticket[];
  counts: { open: number; resolved: number; refunds: number; complaints: number; queries: number; support: number; refundedPaise: number };
}

export interface Coupon {
  id: string;
  code: string;
  title: string;
  description: string | null;
  discountType: 'PERCENTAGE' | 'FIXED';
  discountValue: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  usageLimitTotal: number | null;
  usageLimitPerUser: number | null;
  usedCount: number;
  startsAt: string;
  expiresAt: string | null;
  isActive: boolean;
}

export interface NotificationEvent {
  id: string;
  orderId: string | null;
  channel: string;
  adapterMode: string;
  eventType: string;
  recipientPhone: string;
  templateName: string;
  templatePayload?: { text?: string } | null;
  status: string;
  attemptCount: number;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
}
export interface NotificationsData { mode: string; liveConfigured: boolean; events: NotificationEvent[] }

export interface EvolutionStatus {
  mode: string;
  evolutionSelected: boolean;
  configured: boolean;
  apiUrl: string | null;
  instance: string;
  instanceExists: boolean | null;
  connected: boolean;
  loggedIn: boolean;
  phone: string | null;
  profileName: string | null;
  error: string | null;
}

export interface SettingsData {
  settings: {
    id: number;
    storeName: string;
    supportPhone: string;
    supportEmail: string;
    ownerWhatsappPhone: string;
    deliveryFeePaise: number;
    freeDeliveryThresholdPaise: number;
    codEnabled: boolean;
    codMaxOrderPaise: number | null;
    defaultLowStockThreshold: number;
    updatedAt: string;
  };
  deliverySlots: { id: string; label: string; startTime: string; endTime: string; maxOrdersPerDay: number | null; isActive: boolean; sortOrder: number }[];
  integrations: { razorpayConfigured: boolean; razorpayMode: string; whatsappMode: string; whatsappLiveConfigured: boolean; storageMode: string };
}

export type BatchStatus = 'ACTIVE' | 'NEAR_EXPIRY' | 'EXPIRED' | 'CLEARED';
export interface Batch {
  id: string;
  batchCode: string;
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  categoryName: string;
  sellingPricePaise: number;
  binLocation: string | null;
  supplierId: string | null;
  supplierName: string | null;
  qtyReceived: number;
  qtyRemaining: number;
  costPerUnitPaise: number | null;
  expiryDate: string;
  clearanceDiscountPercent: number;
  status: BatchStatus;
  daysLeft: number;
}
export interface BatchesData { batches: Batch[]; counts: { total: number; expired: number; expiringSoon48h: number; expiring7d: number; cleared: number } }

export type RiskLevel = 'STOCKOUT' | 'REORDER_NOW' | 'WATCH' | 'HEALTHY';
export interface DemandItem {
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  categoryName: string;
  stockQty: number;
  lowStockThreshold: number;
  binLocation: string | null;
  gstRatePercent: number;
  sellingPricePaise: number;
  costPricePaise: number | null;
  unitsSold14d: number;
  revenue14dPaise: number;
  dailyVelocity: number;
  daysOfCover: number | null;
  suggestedReorderQty: number;
  riskLevel: RiskLevel;
}
export interface DemandData { items: DemandItem[]; summary: { stockouts: number; reorderNow: number; watch: number; healthy: number } }

export interface Supplier {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string | null;
  gstin: string | null;
  categoriesSupplied: string;
  leadTimeDays: number;
  ratingTenths: number;
  isActive: boolean;
  poCount: number;
}
export interface PurchaseOrder {
  id: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  status: 'DRAFT' | 'ORDERED' | 'RECEIVED' | 'CANCELLED';
  expectedDate: string | null;
  receivedAt: string | null;
  totalPaise: number;
  notes: string | null;
  itemsJson: { sku: string; variantId: string; qtyOrdered: number; productName: string; qtyReceived: number; variantLabel: string; unitCostPaise: number }[];
  createdAt: string;
}

export interface FinanceData {
  gstSlabs: { gstRatePercent: number; unitsSold: number; grossPaise: number; taxablePaise: number; cgstPaise: number; sgstPaise: number; totalGstPaise: number }[];
  totals: {
    grossPaise: number;
    taxablePaise: number;
    totalGstPaise: number;
    razorpayGrossPaise: number;
    razorpayOrderCount: number;
    estGatewayFeePaise: number;
    refundsCount: number;
    refundsPaise: number;
    codPendingPaise: number;
    codCollectedPaise: number;
  };
  codByDriver: { driverId: string; driverName: string; vehicleNumber: string; zone: string; codPendingPaise: number; codCollectedPaise: number; codOrderCount: number }[];
}

export type RfmSegment = 'VIP' | 'LOYAL' | 'AT_RISK' | 'NEW' | string;
export interface RfmData {
  customers: { id: string; fullName: string; email: string; phone: string | null; orderCount: number; totalSpentPaise: number; lastOrderAt: string | null; recencyDays: number | null; segment: RfmSegment }[];
  summary: { vip: number; loyal: number; atRisk: number; new: number };
}
export interface AbandonedData {
  carts: {
    cartId: string;
    userId: string;
    customerName: string;
    customerEmail: string;
    couponCode: string | null;
    updatedAt: string;
    items: { productName: string; variantLabel: string; quantity: number; unitPricePaise: number }[];
    itemCount: number;
    valuePaise: number;
    idleHours: number;
  }[];
  totalAbandonedValuePaise: number;
}
export type BannerTheme = 'amber' | 'ink' | 'emerald' | 'crimson';
export interface Banner {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  couponCode: string | null;
  theme: BannerTheme;
  sortOrder: number;
  isActive: boolean;
  endsAt: string | null;
}
export interface RbacData {
  staffUsers: { id: string; fullName: string; email: string; roleCode: string; lastLoginAt: string | null }[];
  matrix: ({ role: string; label: string } & Record<string, boolean | string>)[];
}
