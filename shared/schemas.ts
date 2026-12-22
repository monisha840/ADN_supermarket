import { z } from 'zod';

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Please enter your full name').max(120),
  email: z.email('Please enter a valid email address').max(180),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{8,15}$/, 'Please enter a valid mobile number')
    .optional()
    .or(z.literal('')),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
});

export const loginSchema = z.object({
  email: z.email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const setupAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.email('Please enter a valid email address').optional(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100).optional(),
});

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{8,15}$/, 'Please enter a valid mobile number')
    .optional()
    .or(z.literal('')),
});

export const addressSchema = z.object({
  label: z.string().trim().min(1, 'Label is required').max(40),
  recipientName: z.string().trim().min(2, 'Recipient name is required').max(120),
  phone: z.string().trim().regex(/^\+?[0-9\s-]{8,15}$/, 'Enter a valid mobile number'),
  line1: z.string().trim().min(4, 'House / street address is required').max(200),
  line2: z.string().trim().max(200).optional().or(z.literal('')),
  landmark: z.string().trim().max(120).optional().or(z.literal('')),
  city: z.string().trim().min(2, 'City is required').max(80),
  state: z.string().trim().min(2, 'State is required').max(80),
  postalCode: z.string().trim().regex(/^[0-9]{5,6}$/, 'Enter a valid 5–6 digit postal code'),
  isDefault: z.boolean().optional(),
});

export const cartItemSchema = z.object({
  variantId: z.uuid('Invalid product variant'),
  quantity: z.number().int().min(1, 'Minimum quantity is 1').max(99, 'Maximum quantity is 99'),
});

export const applyCouponSchema = z.object({
  code: z.string().trim().min(2, 'Enter a coupon code').max(40),
});

export const checkoutOrderSchema = z.object({
  addressId: z.uuid('Please select a delivery address'),
  paymentMethod: z.enum(['COD', 'RAZORPAY']),
  deliverySlotId: z.uuid().nullable().optional(),
  deliveryDate: z.string().trim().max(20).nullable().optional(),
  couponCode: z.string().trim().max(40).nullable().optional(),
  customerNote: z.string().trim().max(300).optional(),
});

export const razorpayVerifySchema = z.object({
  orderId: z.uuid(),
  razorpayOrderId: z.string().min(5),
  razorpayPaymentId: z.string().min(5),
  razorpaySignature: z.string().min(10),
});

export const orderStatusUpdateSchema = z.object({
  status: z.enum([
    'PENDING_PAYMENT',
    'PLACED',
    'CONFIRMED',
    'PACKED',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
  ]),
  note: z.string().trim().max(300).optional(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2, 'Category name is required').max(80),
  slug: z.string().trim().max(100).optional(),
  description: z.string().trim().max(300).optional().or(z.literal('')),
  imageUrl: z.string().trim().max(500).optional().or(z.literal('')),
  sortOrder: z.number().int().min(0).max(999).optional(),
  isActive: z.boolean().optional(),
});

export const variantInputSchema = z.object({
  id: z.uuid().optional(),
  sku: z.string().trim().min(2, 'SKU is required').max(64),
  label: z.string().trim().min(1, 'Variant label is required').max(60),
  mrpRupees: z.number().min(0, 'MRP must be >= 0'),
  sellingPriceRupees: z.number().min(0, 'Selling price must be >= 0'),
  stockQty: z.number().int().min(0, 'Stock cannot be negative'),
  lowStockThreshold: z.number().int().min(0).max(10000).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export const productInputSchema = z.object({
  categoryId: z.uuid('Please select a category'),
  name: z.string().trim().min(2, 'Product name is required').max(140),
  slug: z.string().trim().max(160).optional(),
  shortDescription: z.string().trim().max(240).optional().or(z.literal('')),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(3000),
  benefits: z.array(z.string().trim().min(1).max(160)).max(10).optional(),
  searchKeywords: z.string().trim().max(300).optional().or(z.literal('')),
  isFeatured: z.boolean().optional(),
  isActive: z.boolean().optional(),
  imageUrl: z.string().trim().max(500).optional().or(z.literal('')),
  variants: z.array(variantInputSchema).min(1, 'Add at least one size/weight variant'),
});

export const stockAdjustmentSchema = z.object({
  qtyDelta: z.number().int().refine((v) => v !== 0, 'Adjustment cannot be zero'),
  movementType: z.enum(['RESTOCK', 'ADMIN_ADJUSTMENT', 'DAMAGE_WRITE_OFF']),
  reason: z.string().trim().min(2, 'Provide a brief reason').max(200),
});

export const couponInputSchema = z.object({
  code: z.string().trim().min(2, 'Coupon code is required').max(40),
  title: z.string().trim().min(2, 'Title is required').max(100),
  description: z.string().trim().max(240).optional().or(z.literal('')),
  discountType: z.enum(['PERCENTAGE', 'FIXED']),
  discountValue: z.number().positive('Discount value must be greater than 0'),
  maxDiscountRupees: z.number().positive().nullable().optional(),
  minOrderRupees: z.number().min(0).optional(),
  usageLimitTotal: z.number().int().positive().nullable().optional(),
  usageLimitPerUser: z.number().int().positive().nullable().optional(),
  startsAt: z.string().min(1),
  expiresAt: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
});

export const storeSettingsSchema = z.object({
  storeName: z.string().trim().min(2).max(100),
  supportPhone: z.string().trim().max(25).optional().or(z.literal('')),
  supportEmail: z.string().trim().max(160).optional().or(z.literal('')),
  ownerWhatsappPhone: z.string().trim().max(25).optional().or(z.literal('')),
  deliveryFeeRupees: z.number().min(0).max(5000),
  freeDeliveryThresholdRupees: z.number().min(0).max(50000),
  codEnabled: z.boolean(),
  codMaxOrderRupees: z.number().min(0).nullable().optional(),
  defaultLowStockThreshold: z.number().int().min(0).max(1000),
});

export const deliverySlotSchema = z.object({
  label: z.string().trim().min(3).max(80),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  maxOrdersPerDay: z.number().int().positive().nullable().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export const reviewInputSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(100).optional().or(z.literal('')),
  comment: z.string().trim().min(4, 'Please write a short review').max(800),
});
