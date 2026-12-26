import type { OrderStatus, PaymentMethod, PaymentStatus, RoleCode } from '../shared/constants.ts';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  authProvider: string;
  roles: RoleCode[];
}

export interface StoreConfig {
  storeName: string;
  supportPhone: string;
  supportEmail: string;
  deliveryFeePaise: number;
  freeDeliveryThresholdPaise: number;
  codEnabled: boolean;
  codMaxOrderPaise: number | null;
  razorpayConfigured: boolean;
  demoLoginEnabled?: boolean;
  /** Public download link for the Android app (APK), when published. */
  androidApkUrl?: string | null;
  razorpayKeyId: string | null;
  whatsappMode: 'META_CLOUD' | 'EVOLUTION' | 'MOCK';
  deliverySlots: DeliverySlot[];
}

export interface PublicCoupon {
  code: string;
  title: string;
  description: string | null;
  discountType: 'PERCENTAGE' | 'FIXED';
  discountValue: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  expiresAt: string | null;
}

export interface DeliverySlot {
  id: string;
  label: string;
  startTime: string;
  endTime: string;
  maxOrdersPerDay: number | null;
  isActive: boolean;
  sortOrder: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  imageUrl?: string | null;
  sortOrder: number;
  isActive?: boolean;
  productCount: number;
}

export interface ProductVariant {
  id: string;
  sku: string;
  label: string;
  mrpPaise: number;
  sellingPricePaise: number;
  discountPercent: number;
  stockQty: number;
  lowStockThreshold: number;
  isDefault: boolean;
  isActive?: boolean;
}

export interface ProductSummary {
  id: string;
  categoryId?: string;
  categoryName: string;
  categorySlug: string;
  name: string;
  slug: string;
  shortDescription?: string | null;
  description?: string;
  benefits?: string[];
  isFeatured?: boolean;
  soldCount?: number;
  imageUrl: string | null;
  variants: ProductVariant[];
  defaultPricePaise: number;
  maxDiscountPercent: number;
  totalStock: number;
}

export interface ProductReview {
  id: string;
  rating: number;
  title: string | null;
  comment: string;
  createdAt: string;
  reviewerName: string;
}

export interface ProductDetail extends ProductSummary {
  description: string;
  benefits: string[];
  images: Array<{ id: string; url: string; altText: string; isPrimary: boolean }>;
  reviews: ProductReview[];
  avgRating: number | null;
  canReview: boolean;
  related: ProductSummary[];
}

export interface CartItem {
  id: string;
  variantId: string;
  productId: string;
  productName: string;
  productSlug: string;
  categoryName: string;
  variantLabel: string;
  sku: string;
  imageUrl: string | null;
  quantity: number;
  mrpPaise: number;
  unitPricePaise: number;
  discountPercent: number;
  lineTotalPaise: number;
  stockQty: number;
  issue: string | null;
}

export interface CartSummary {
  cartId: string;
  items: CartItem[];
  itemCount: number;
  subtotalMrpPaise: number;
  subtotalSellingPaise: number;
  productDiscountPaise: number;
  coupon: {
    code: string;
    title?: string;
    discountPaise: number;
    valid: boolean;
    message: string;
  } | null;
  couponDiscountPaise: number;
  deliveryFeePaise: number;
  freeDeliveryThresholdPaise: number;
  amountForFreeDeliveryPaise: number;
  grandTotalPaise: number;
  codEnabled: boolean;
  codMaxOrderPaise: number | null;
  hasIssues: boolean;
}

export interface Address {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2?: string | null;
  landmark?: string | null;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
}

export interface OrderItemSnapshot {
  id: string;
  productId: string;
  variantId: string;
  categoryNameSnapshot: string;
  productNameSnapshot: string;
  variantLabelSnapshot: string;
  skuSnapshot: string;
  imageUrlSnapshot: string | null;
  mrpPaiseSnapshot: number;
  unitPricePaiseSnapshot: number;
  quantity: number;
  lineTotalPaise: number;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  userId: string;
  orderStatus: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  subtotalMrpPaise: number;
  subtotalSellingPaise: number;
  productDiscountPaise: number;
  couponCodeSnapshot: string | null;
  couponDiscountPaise: number;
  deliveryFeePaise: number;
  grandTotalPaise: number;
  shippingAddressSnapshot: Omit<Address, 'id' | 'isDefault'>;
  customerSnapshot: { name: string; email: string; phone?: string | null };
  deliverySlotSnapshot: { id?: string; label: string; date?: string | null } | null;
  customerNote: string | null;
  cancelledReason: string | null;
  assignedDriverId?: string | null;
  assignedDriver?: {
    id: string;
    fullName: string;
    phone: string;
    vehicleType: string;
    vehicleNumber: string;
    zone: string;
    status: string;
  } | null;
  placedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  items?: OrderItemSnapshot[];
  history?: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: OrderStatus;
    note: string | null;
    createdAt: string;
  }>;
  payments?: Array<{
    id: string;
    provider: string;
    providerOrderId: string | null;
    providerPaymentId: string | null;
    status: string;
    verifiedVia: string | null;
  }>;
}
