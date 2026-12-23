import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// 1. Users
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull().unique(),
    phone: text('phone'),
    fullName: text('full_name').notNull(),
    passwordHash: text('password_hash'),
    authProvider: text('auth_provider').notNull().default('local'),
    externalAuthUid: text('external_auth_uid').unique(),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('users_phone_idx').on(t.phone)],
);

// 2. Roles
export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 3. User Role Assignments (extensible RBAC)
export const userRoles = pgTable(
  'user_roles',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] })],
);

// 4. Sessions (opaque SHA-256 hashed tokens for email/password login)
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_expires_idx').on(t.userId, t.expiresAt)],
);

// 5. Customer Delivery Addresses
export const addresses = pgTable(
  'addresses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    recipientName: text('recipient_name').notNull(),
    phone: text('phone').notNull(),
    line1: text('line1').notNull(),
    line2: text('line2'),
    landmark: text('landmark'),
    city: text('city').notNull(),
    state: text('state').notNull(),
    postalCode: text('postal_code').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('addresses_user_idx').on(t.userId)],
);

// 6. Categories
export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    description: text('description'),
    imageUrl: text('image_url'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('categories_active_sort_idx').on(t.isActive, t.sortOrder)],
);

// 7. Products
export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    shortDescription: text('short_description'),
    description: text('description').notNull(),
    benefits: jsonb('benefits').$type<string[]>().notNull().default([]),
    searchKeywords: text('search_keywords'),
    isFeatured: boolean('is_featured').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    soldCount: integer('sold_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('products_category_active_idx').on(t.categoryId, t.isActive),
    index('products_featured_idx').on(t.isFeatured, t.isActive),
    index('products_sold_count_idx').on(t.soldCount),
  ],
);

// 8. Product Images
export const productImages = pgTable(
  'product_images',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    altText: text('alt_text').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isPrimary: boolean('is_primary').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('product_images_product_idx').on(t.productId, t.sortOrder)],
);

// 9. Product Variants (independent SKU, MRP, selling price, stock)
export const productVariants = pgTable(
  'product_variants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    sku: text('sku').notNull().unique(),
    label: text('label').notNull(),
    mrpPaise: integer('mrp_paise').notNull(),
    sellingPricePaise: integer('selling_price_paise').notNull(),
    stockQty: integer('stock_qty').notNull().default(0),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(10),
    binLocation: text('bin_location').default('A1-01'),
    gstRatePercent: smallint('gst_rate_percent').notNull().default(5),
    costPricePaise: integer('cost_price_paise'),
    isDefault: boolean('is_default').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('variants_product_idx').on(t.productId, t.isActive, t.sortOrder),
    index('variants_stock_idx').on(t.stockQty),
    check('variants_mrp_non_neg', sql`${t.mrpPaise} >= 0`),
    check('variants_selling_valid', sql`${t.sellingPricePaise} >= 0 AND ${t.sellingPricePaise} <= ${t.mrpPaise}`),
    check('variants_stock_non_neg', sql`${t.stockQty} >= 0`),
  ],
);

// 10. Delivery Slots
export const deliverySlots = pgTable('delivery_slots', {
  id: uuid('id').defaultRandom().primaryKey(),
  label: text('label').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  maxOrdersPerDay: integer('max_orders_per_day'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 11. Store Settings (singleton row id = 1)
export const storeSettings = pgTable('store_settings', {
  id: smallint('id').primaryKey().default(1),
  storeName: text('store_name').notNull().default('YelloMart'),
  supportPhone: text('support_phone').notNull().default('+91 98765 43210'),
  supportEmail: text('support_email').notNull().default('support@yellomart.local'),
  ownerWhatsappPhone: text('owner_whatsapp_phone').default(''),
  deliveryFeePaise: integer('delivery_fee_paise').notNull().default(4000),
  freeDeliveryThresholdPaise: integer('free_delivery_threshold_paise').notNull().default(49900),
  codEnabled: boolean('cod_enabled').notNull().default(true),
  codMaxOrderPaise: integer('cod_max_order_paise').default(1000000),
  defaultLowStockThreshold: integer('default_low_stock_threshold').notNull().default(10),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 12. Carts
export const carts = pgTable('carts', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  couponCode: text('coupon_code'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 13. Cart Items
export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('cart_items_unique_idx').on(t.cartId, t.variantId),
    check('cart_items_qty_valid', sql`${t.quantity} > 0 AND ${t.quantity} <= 99`),
  ],
);

// 14. Coupons
export const coupons = pgTable(
  'coupons',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    title: text('title').notNull(),
    description: text('description'),
    discountType: text('discount_type').notNull(), // PERCENTAGE | FIXED
    discountValue: integer('discount_value').notNull(), // 1-100 or paise
    maxDiscountPaise: integer('max_discount_paise'),
    minOrderPaise: integer('min_order_paise').notNull().default(0),
    usageLimitTotal: integer('usage_limit_total'),
    usageLimitPerUser: integer('usage_limit_per_user'),
    usedCount: integer('used_count').notNull().default(0),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('coupons_value_pos', sql`${t.discountValue} > 0`),
    check('coupons_used_non_neg', sql`${t.usedCount} >= 0`),
  ],
);

// 15. Orders
export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderNumber: text('order_number').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    idempotencyKey: text('idempotency_key').notNull(),
    orderStatus: text('order_status').notNull(),
    paymentMethod: text('payment_method').notNull(), // COD | RAZORPAY
    paymentStatus: text('payment_status').notNull(),
    subtotalMrpPaise: integer('subtotal_mrp_paise').notNull(),
    subtotalSellingPaise: integer('subtotal_selling_paise').notNull(),
    productDiscountPaise: integer('product_discount_paise').notNull(),
    couponCodeSnapshot: text('coupon_code_snapshot'),
    couponDiscountPaise: integer('coupon_discount_paise').notNull().default(0),
    deliveryFeePaise: integer('delivery_fee_paise').notNull().default(0),
    grandTotalPaise: integer('grand_total_paise').notNull(),
    shippingAddressSnapshot: jsonb('shipping_address_snapshot')
      .$type<{
        label: string;
        recipientName: string;
        phone: string;
        line1: string;
        line2?: string | null;
        landmark?: string | null;
        city: string;
        state: string;
        postalCode: string;
      }>()
      .notNull(),
    customerSnapshot: jsonb('customer_snapshot')
      .$type<{ name: string; email: string; phone?: string | null }>()
      .notNull(),
    deliverySlotSnapshot: jsonb('delivery_slot_snapshot').$type<{
      id?: string;
      label: string;
      date?: string | null;
    } | null>(),
    customerNote: text('customer_note'),
    cancelledReason: text('cancelled_reason'),
    assignedDriverId: uuid('assigned_driver_id').references(() => deliveryDrivers.id, {
      onDelete: 'set null',
    }),
    placedAt: timestamp('placed_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('orders_user_idempotency_idx').on(t.userId, t.idempotencyKey),
    index('orders_user_created_idx').on(t.userId, t.createdAt),
    index('orders_status_created_idx').on(t.orderStatus, t.createdAt),
    index('orders_created_idx').on(t.createdAt),
    check('orders_total_non_neg', sql`${t.grandTotalPaise} >= 0`),
  ],
);

// 16. Order Items (immutable purchase-time snapshots)
export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'restrict' }),
    categoryNameSnapshot: text('category_name_snapshot').notNull(),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    variantLabelSnapshot: text('variant_label_snapshot').notNull(),
    skuSnapshot: text('sku_snapshot').notNull(),
    imageUrlSnapshot: text('image_url_snapshot'),
    mrpPaiseSnapshot: integer('mrp_paise_snapshot').notNull(),
    unitPricePaiseSnapshot: integer('unit_price_paise_snapshot').notNull(),
    quantity: integer('quantity').notNull(),
    lineTotalPaise: integer('line_total_paise').notNull(),
  },
  (t) => [
    index('order_items_order_idx').on(t.orderId),
    index('order_items_product_idx').on(t.productId),
    check('order_items_qty_pos', sql`${t.quantity} > 0`),
  ],
);

// 17. Order Status History (append-only timeline)
export const orderStatusHistory = pgTable(
  'order_status_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    fromStatus: text('from_status'),
    toStatus: text('to_status').notNull(),
    note: text('note'),
    changedByUserId: uuid('changed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('order_status_history_order_idx').on(t.orderId, t.createdAt)],
);

// 18. Coupon Redemptions
export const couponRedemptions = pgTable(
  'coupon_redemptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    couponId: uuid('coupon_id')
      .notNull()
      .references(() => coupons.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    orderId: uuid('order_id')
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: 'restrict' }),
    discountAppliedPaise: integer('discount_applied_paise').notNull(),
    status: text('status').notNull().default('APPLIED'), // APPLIED | RELEASED
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('coupon_redemptions_lookup_idx').on(t.couponId, t.userId, t.status)],
);

// 19. Inventory Movements (append-only stock ledger)
export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'restrict' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    movementType: text('movement_type').notNull(),
    qtyDelta: integer('qty_delta').notNull(),
    qtyAfter: integer('qty_after').notNull(),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('inventory_movements_variant_idx').on(t.variantId, t.createdAt)],
);

// 20. Payments
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    provider: text('provider').notNull(), // RAZORPAY | COD
    providerOrderId: text('provider_order_id').unique(),
    providerPaymentId: text('provider_payment_id').unique(),
    providerSignature: text('provider_signature'),
    amountPaise: integer('amount_paise').notNull(),
    currency: text('currency').notNull().default('INR'),
    status: text('status').notNull(),
    verifiedVia: text('verified_via'),
    failureReason: text('failure_reason'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('payments_order_idx').on(t.orderId)],
);

// 21. Payment Webhook Events (strict idempotency)
export const paymentWebhookEvents = pgTable('payment_webhook_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  provider: text('provider').notNull().default('RAZORPAY'),
  providerEventId: text('provider_event_id').notNull().unique(),
  eventType: text('event_type').notNull(),
  signatureValid: boolean('signature_valid').notNull(),
  payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
  processingStatus: text('processing_status').notNull().default('RECEIVED'),
  errorMessage: text('error_message'),
  processedAt: timestamp('processed_at', { withTimezone: true }),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
});

// 22. Notification Events (WhatsApp outbox)
export const notificationEvents = pgTable(
  'notification_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    channel: text('channel').notNull().default('WHATSAPP'),
    adapterMode: text('adapter_mode').notNull(), // META_CLOUD | MOCK
    eventType: text('event_type').notNull(),
    recipientPhone: text('recipient_phone').notNull(),
    templateName: text('template_name').notNull(),
    templatePayload: jsonb('template_payload').$type<Record<string, unknown>>().notNull(),
    dedupeKey: text('dedupe_key').notNull().unique(),
    status: text('status').notNull().default('PENDING'), // PENDING | SENT | MOCK_LOGGED | FAILED
    attemptCount: integer('attempt_count').notNull().default(0),
    lastError: text('last_error'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('notifications_order_idx').on(t.orderId)],
);

// 23. Notification Attempts
export const notificationAttempts = pgTable('notification_attempts', {
  id: uuid('id').defaultRandom().primaryKey(),
  notificationEventId: uuid('notification_event_id')
    .notNull()
    .references(() => notificationEvents.id, { onDelete: 'cascade' }),
  attemptNumber: integer('attempt_number').notNull(),
  adapterMode: text('adapter_mode').notNull(),
  httpStatus: integer('http_status'),
  providerMessageId: text('provider_message_id'),
  success: boolean('success').notNull(),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 24. Admin Activity Logs (append-only)
export const adminActivityLogs = pgTable(
  'admin_activity_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorUserId: uuid('actor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    beforeJson: jsonb('before_json').$type<Record<string, unknown> | null>(),
    afterJson: jsonb('after_json').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('admin_activity_created_idx').on(t.createdAt)],
);

// 25. Wishlists
export const wishlists = pgTable(
  'wishlists',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.productId] })],
);

// 26. Product Reviews (verified purchasers only)
export const productReviews = pgTable(
  'product_reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    orderItemId: uuid('order_item_id')
      .notNull()
      .unique()
      .references(() => orderItems.id, { onDelete: 'restrict' }),
    rating: smallint('rating').notNull(),
    title: text('title'),
    comment: text('comment').notNull(),
    isPublished: boolean('is_published').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('reviews_product_idx').on(t.productId),
    check('reviews_rating_range', sql`${t.rating} >= 1 AND ${t.rating} <= 5`),
  ],
);

// 27. Delivery Drivers (local fleet management)
export const deliveryDrivers = pgTable(
  'delivery_drivers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    vehicleType: text('vehicle_type').notNull().default('EV_SCOOTER'), // EV_SCOOTER | BIKE | VAN
    vehicleNumber: text('vehicle_number').notNull(),
    zone: text('zone').notNull().default('Central Zone'),
    status: text('status').notNull().default('AVAILABLE'), // AVAILABLE | ON_DELIVERY | OFF_DUTY
    isActive: boolean('is_active').notNull().default(true),
    completedDeliveries: integer('completed_deliveries').notNull().default(0),
    ratingTenths: integer('rating_tenths').notNull().default(48), // 48 => 4.8 stars
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('delivery_drivers_status_idx').on(t.status, t.isActive)],
);

// 28. Support Tickets, Complaints, Refunds & Queries
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ticketNumber: text('ticket_number').notNull().unique(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    orderNumber: text('order_number'),
    customerName: text('customer_name').notNull(),
    customerEmail: text('customer_email').notNull(),
    customerPhone: text('customer_phone'),
    type: text('type').notNull().default('QUERY'), // COMPLAINT | REFUND | QUERY | SUPPORT
    topic: text('topic').notNull(),
    resolution: text('resolution'),
    refundAmountPaise: integer('refund_amount_paise'),
    description: text('description').notNull(),
    priority: text('priority').notNull().default('NORMAL'), // LOW | NORMAL | HIGH | URGENT
    status: text('status').notNull().default('OPEN'), // OPEN | IN_PROGRESS | RESOLVED | REFUNDED | CLOSED
    adminNote: text('admin_note'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('support_tickets_status_idx').on(t.status, t.createdAt),
    index('support_tickets_type_idx').on(t.type),
  ],
);

// 29. Suppliers Directory
export const suppliers = pgTable('suppliers', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  contactName: text('contact_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email'),
  gstin: text('gstin'),
  categoriesSupplied: text('categories_supplied').notNull().default('Groceries'),
  leadTimeDays: integer('lead_time_days').notNull().default(2),
  ratingTenths: integer('rating_tenths').notNull().default(46),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 30. Product Batches & Expiry Tracking (FEFO)
export const productBatches = pgTable(
  'product_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'cascade' }),
    supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    batchCode: text('batch_code').notNull(),
    qtyReceived: integer('qty_received').notNull(),
    qtyRemaining: integer('qty_remaining').notNull(),
    costPerUnitPaise: integer('cost_per_unit_paise'),
    manufacturedAt: timestamp('manufactured_at', { withTimezone: true }),
    expiryDate: timestamp('expiry_date', { withTimezone: true }).notNull(),
    clearanceDiscountPercent: smallint('clearance_discount_percent').notNull().default(0),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | NEAR_EXPIRY | EXPIRED | CLEARED
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('batches_expiry_idx').on(t.expiryDate, t.status),
    index('batches_variant_idx').on(t.variantId),
  ],
);

// 31. Purchase Orders (Procurement & GRN check-in)
export const purchaseOrders = pgTable(
  'purchase_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    poNumber: text('po_number').notNull().unique(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    status: text('status').notNull().default('ORDERED'), // DRAFT | ORDERED | RECEIVED | CANCELLED
    expectedDate: timestamp('expected_date', { withTimezone: true }),
    receivedAt: timestamp('received_at', { withTimezone: true }),
    totalPaise: integer('total_paise').notNull().default(0),
    notes: text('notes'),
    itemsJson: jsonb('items_json')
      .$type<
        Array<{
          variantId: string;
          sku: string;
          productName: string;
          variantLabel: string;
          qtyOrdered: number;
          qtyReceived: number;
          unitCostPaise: number;
        }>
      >()
      .notNull()
      .default([]),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('po_status_created_idx').on(t.status, t.createdAt)],
);

// 32. Storefront Promotional Banners (Visual Merchandising)
export const promoBanners = pgTable(
  'promo_banners',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    badge: text('badge').notNull(),
    title: text('title').notNull(),
    subtitle: text('subtitle').notNull(),
    ctaLabel: text('cta_label').notNull().default('Shop Now'),
    ctaHref: text('cta_href').notNull().default('/catalog'),
    couponCode: text('coupon_code'),
    theme: text('theme').notNull().default('amber'), // amber | ink | emerald | crimson
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('promo_banners_active_sort_idx').on(t.isActive, t.sortOrder)],
);

