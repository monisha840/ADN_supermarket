import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { isDemoAccount } from '../../lib/demo.ts';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  ClipboardList,
  FolderTree,
  Headphones,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PackageCheck,
  Receipt,
  Settings,
  ShoppingCart,
  Sparkles,
  Store,
  Tag,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';

const ADMIN_LINKS = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/fulfillment', label: 'Fulfillment & SLA', icon: PackageCheck },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingCart },
  { to: '/admin/products', label: 'Products & Stock', icon: Package },
  { to: '/admin/inventory', label: 'Batches & Demand', icon: CalendarClock },
  { to: '/admin/suppliers', label: 'Suppliers & POs', icon: Building2 },
  { to: '/admin/categories', label: 'Categories', icon: FolderTree },
  { to: '/admin/customers', label: 'Customers', icon: Users },
  { to: '/admin/drivers', label: 'Drivers & Fleet', icon: Truck },
  { to: '/admin/support', label: 'Support & Refunds', icon: Headphones },
  { to: '/admin/finance', label: 'Finance & GST', icon: Receipt },
  { to: '/admin/growth', label: 'Growth & Merch', icon: Sparkles },
  { to: '/admin/coupons', label: 'Coupons', icon: Tag },
  { to: '/admin/reports', label: 'Reports & Export', icon: BarChart3 },
  { to: '/admin/notifications', label: 'WhatsApp Log', icon: Bell },
  { to: '/admin/activity', label: 'Activity Log', icon: History },
  { to: '/admin/settings', label: 'Store Settings', icon: Settings },
];

export function AdminLayout({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, logout } = useApp();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navContent = (
    <div className="flex h-full flex-col bg-ink text-neutral-300">
      <div className="flex h-16 items-center justify-between border-b border-neutral-800 px-5">
        <Link to="/admin" className="text-lg font-extrabold tracking-tight text-white">
          Yello<span className="text-brand">Mart</span>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1 text-neutral-400 hover:text-white lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="no-scrollbar flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {ADMIN_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-brand text-ink font-semibold'
                    : 'text-neutral-300 hover:bg-neutral-800 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-neutral-800 p-3">
        <Link
          to="/"
          className="flex items-center gap-3 rounded-xl px-3.5 py-2 text-sm text-neutral-300 hover:bg-neutral-800 hover:text-white"
        >
          <Store className="h-4 w-4" />
          <span>View Storefront</span>
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-sm text-neutral-400 hover:bg-neutral-800 hover:text-white"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
        {user && (
          <div className="px-3.5 pt-1 text-xs text-neutral-500">
            <div className="truncate font-medium text-neutral-300">{user.fullName}</div>
            <div className="truncate">{user.email}</div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-bg-muted">
      {/* Desktop fixed sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile slide-in sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[82vw]">{navContent}</aside>
        </div>
      )}

      {/* Main admin workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-bg-surface px-4 sm:px-6 lg:px-8">
          {/* Wraps on narrow screens: page actions drop to their own row instead of overflowing. */}
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
            <div className="flex min-w-[11rem] flex-1 items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink hover:bg-bg-muted lg:hidden"
                aria-label="Open admin menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex min-w-0 items-center gap-2">
                <ClipboardList className="hidden h-4 w-4 shrink-0 text-text-secondary sm:block" />
                <h1 className="truncate text-lg font-bold text-ink">{title}</h1>
              </div>
            </div>
            {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          {isDemoAccount(user) && (
            <div className="mb-4 rounded-xl border border-brand/60 bg-brand-soft px-4 py-2.5 text-xs text-ink">
              <strong>Demo mode.</strong> You are viewing sample data. Orders, stock, products and suppliers can be changed; WhatsApp, store settings, uploads, refunds and deletions are disabled.
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
