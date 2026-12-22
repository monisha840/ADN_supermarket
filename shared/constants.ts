export const ROLE_CODES = {
  CUSTOMER: 'CUSTOMER',
  OWNER_ADMIN: 'OWNER_ADMIN',
  STAFF_MANAGER: 'STAFF_MANAGER',
} as const;

export type RoleCode = (typeof ROLE_CODES)[keyof typeof ROLE_CODES];

export const ORDER_STATUS = {
  PENDING_PAYMENT: 'PENDING_PAYMENT',
  PLACED: 'PLACED',
  CONFIRMED: 'CONFIRMED',
  PACKED: 'PACKED',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
} as const;

export type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];

export const TRACKING_STEPS: OrderStatus[] = [
  ORDER_STATUS.PLACED,
  ORDER_STATUS.CONFIRMED,
  ORDER_STATUS.PACKED,
  ORDER_STATUS.OUT_FOR_DELIVERY,
  ORDER_STATUS.DELIVERED,
];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'Awaiting Payment',
  PLACED: 'Placed',
  CONFIRMED: 'Confirmed',
  PACKED: 'Packed',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING_PAYMENT: [ORDER_STATUS.PLACED, ORDER_STATUS.CANCELLED],
  PLACED: [ORDER_STATUS.CONFIRMED, ORDER_STATUS.CANCELLED],
  CONFIRMED: [ORDER_STATUS.PACKED, ORDER_STATUS.CANCELLED],
  PACKED: [ORDER_STATUS.OUT_FOR_DELIVERY],
  OUT_FOR_DELIVERY: [ORDER_STATUS.DELIVERED],
  DELIVERED: [],
  CANCELLED: [],
};

export const PAYMENT_METHOD = {
  COD: 'COD',
  RAZORPAY: 'RAZORPAY',
} as const;

export type PaymentMethod = (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD];

export const PAYMENT_STATUS = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
  COD_PENDING: 'COD_PENDING',
  COD_COLLECTED: 'COD_COLLECTED',
} as const;

export type PaymentStatus = (typeof PAYMENT_STATUS)[keyof typeof PAYMENT_STATUS];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: 'Pending',
  PAID: 'Paid',
  FAILED: 'Failed',
  REFUNDED: 'Refunded',
  COD_PENDING: 'Pay on Delivery',
  COD_COLLECTED: 'COD Collected',
};

export const MOVEMENT_TYPES = {
  INITIAL_STOCK: 'INITIAL_STOCK',
  ORDER_DEDUCTION: 'ORDER_DEDUCTION',
  ORDER_CANCELLATION_RESTOCK: 'ORDER_CANCELLATION_RESTOCK',
  ADMIN_ADJUSTMENT: 'ADMIN_ADJUSTMENT',
  RESTOCK: 'RESTOCK',
  DAMAGE_WRITE_OFF: 'DAMAGE_WRITE_OFF',
} as const;

export const INITIAL_CATEGORIES = [
  { name: 'Masala & Spices', slug: 'masala-spices', sortOrder: 1 },
  { name: 'Vegetables', slug: 'vegetables', sortOrder: 2 },
  { name: 'Fruits', slug: 'fruits', sortOrder: 3 },
  { name: 'Groceries', slug: 'groceries', sortOrder: 4 },
  { name: 'Rice & Grains', slug: 'rice-grains', sortOrder: 5 },
  { name: 'Dairy', slug: 'dairy', sortOrder: 6 },
  { name: 'Snacks & Beverages', slug: 'snacks-beverages', sortOrder: 7 },
  { name: 'Home Essentials', slug: 'home-essentials', sortOrder: 8 },
  { name: 'Personal Care', slug: 'personal-care', sortOrder: 9 },
  { name: 'Cleaning Products', slug: 'cleaning-products', sortOrder: 10 },
] as const;

export const NOTIFICATION_EVENTS = {
  ORDER_PLACED_OWNER: 'ORDER_PLACED_OWNER',
  ORDER_CONFIRMED_CUSTOMER: 'ORDER_CONFIRMED_CUSTOMER',
  ORDER_STATUS_UPDATED_CUSTOMER: 'ORDER_STATUS_UPDATED_CUSTOMER',
} as const;

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canCustomerCancel(status: OrderStatus): boolean {
  return (
    status === ORDER_STATUS.PENDING_PAYMENT ||
    status === ORDER_STATUS.PLACED ||
    status === ORDER_STATUS.CONFIRMED
  );
}
