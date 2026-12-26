// Admin navigation map (mirrors the website's AdminLayout sidebar) and small shared helpers.
import React from 'react';
import { router, type Href } from 'expo-router';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  FolderTree,
  Headphones,
  History,
  Package,
  PackageCheck,
  Receipt,
  Settings,
  ShoppingCart,
  Sparkles,
  Tag,
  Truck,
  Users,
} from 'lucide-react-native';
import { colors } from '../../theme/tokens';

export function go(path: string) {
  router.push(path as Href);
}

type IconCmp = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

export type AdminSection = { route: string; label: string; sub: string; icon: IconCmp; group: 'Operations' | 'Catalog' | 'People' | 'Money & growth' | 'System' };

export const ADMIN_SECTIONS: AdminSection[] = [
  { route: '/admin/fulfillment', label: 'Fulfillment & SLA', sub: 'Pick lists & timers', icon: PackageCheck, group: 'Operations' },
  { route: '/admin/orders', label: 'Orders', sub: 'Status, riders, COD', icon: ShoppingCart, group: 'Operations' },
  { route: '/admin/drivers', label: 'Drivers & Fleet', sub: 'Riders & zones', icon: Truck, group: 'Operations' },
  { route: '/admin/products', label: 'Products & Stock', sub: 'Prices & inventory', icon: Package, group: 'Catalog' },
  { route: '/admin/inventory', label: 'Batches & Demand', sub: 'FEFO expiry & bins', icon: CalendarClock, group: 'Catalog' },
  { route: '/admin/suppliers', label: 'Suppliers & POs', sub: 'Vendors & GRN stock', icon: Building2, group: 'Catalog' },
  { route: '/admin/categories', label: 'Categories', sub: 'Aisles & ordering', icon: FolderTree, group: 'Catalog' },
  { route: '/admin/customers', label: 'Customers', sub: 'Accounts & history', icon: Users, group: 'People' },
  { route: '/admin/support', label: 'Support & Refunds', sub: 'Tickets & notes', icon: Headphones, group: 'People' },
  { route: '/admin/finance', label: 'Finance & GST', sub: 'Tax slabs & COD cash', icon: Receipt, group: 'Money & growth' },
  { route: '/admin/growth', label: 'Growth & Merch', sub: 'RFM, banners & RBAC', icon: Sparkles, group: 'Money & growth' },
  { route: '/admin/coupons', label: 'Coupons', sub: 'Offers & usage', icon: Tag, group: 'Money & growth' },
  { route: '/admin/reports', label: 'Reports', sub: 'Sales trends', icon: BarChart3, group: 'Money & growth' },
  { route: '/admin/notifications', label: 'WhatsApp Log', sub: 'Message outbox', icon: Bell, group: 'System' },
  { route: '/admin/activity', label: 'Activity Log', sub: 'Audit trail', icon: History, group: 'System' },
  { route: '/admin/settings', label: 'Store Settings', sub: 'Fees & delivery slots', icon: Settings, group: 'System' },
];

export const DRIVER_STATUS_META: Record<string, { label: string; color: string; tone: 'success' | 'info' | 'neutral' }> = {
  AVAILABLE: { label: 'Available', color: colors.success, tone: 'success' },
  ON_DELIVERY: { label: 'On delivery', color: colors.info, tone: 'info' },
  OFF_DUTY: { label: 'Off duty', color: colors.textTertiary, tone: 'neutral' },
};

export const VEHICLE_LABELS: Record<string, string> = { EV_SCOOTER: 'EV scooter', BIKE: 'Bike', VAN: 'Van' };

/** YYYY-MM-DD for today + n days (local). */
export function daysFromNow(n: number): string {
  return new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
}

export function pluralize(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** "2026-12-24" → "24 Dec" without timezone drift. */
export function shortDay(ymd: string): string {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function initials(name: string | null | undefined): string {
  return (name ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}
