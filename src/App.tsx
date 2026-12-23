import React from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { StoreLayout } from './components/layout/StoreLayout.tsx';
import { Button, ToastViewport } from './components/ui/Primitives.tsx';
import { HomePage } from './pages/storefront/Home.tsx';
import { CatalogPage } from './pages/storefront/Catalog.tsx';
import { ProductDetailPage } from './pages/storefront/ProductDetail.tsx';
import { CartPage } from './pages/storefront/CartPage.tsx';
import { CheckoutPage } from './pages/storefront/CheckoutPage.tsx';
import { AuthPage } from './pages/storefront/AuthPage.tsx';
import { AccountPage } from './pages/storefront/AccountPage.tsx';
import { OrderDetailPage } from './pages/storefront/OrderDetailPage.tsx';
import { SupportCenterPage } from './pages/storefront/SupportCenterPage.tsx';
import { SplashPreloader } from './components/storefront/SplashPreloader.tsx';
import {
  AboutPage,
  ContactPage,
  FaqPage,
  PrivacyPolicyPage,
  RefundPolicyPage,
  ShippingPolicyPage,
  TermsPage,
} from './pages/storefront/InfoPages.tsx';
import { AdminGuard } from './pages/admin/AdminGuard.tsx';
import { AdminOverviewPage } from './pages/admin/AdminOverview.tsx';
import { AdminProductsPage } from './pages/admin/AdminProducts.tsx';
import { AdminCategoriesPage } from './pages/admin/AdminCategories.tsx';
import { AdminOrderDetailPage, AdminOrdersPage } from './pages/admin/AdminOrders.tsx';
import { AdminCustomersPage } from './pages/admin/AdminCustomers.tsx';
import { AdminDriversPage } from './pages/admin/AdminDrivers.tsx';
import { AdminSupportPage } from './pages/admin/AdminSupport.tsx';
import { AdminCouponsPage } from './pages/admin/AdminCoupons.tsx';
import { AdminReportsPage } from './pages/admin/AdminReports.tsx';
import {
  AdminActivityPage,
  AdminNotificationsPage,
  AdminSettingsPage,
} from './pages/admin/AdminOperations.tsx';
import { AdminFulfillmentPage } from './pages/admin/AdminFulfillment.tsx';
import { AdminInventoryOpsPage } from './pages/admin/AdminInventoryOps.tsx';
import { AdminSuppliersPage } from './pages/admin/AdminSuppliers.tsx';
import { AdminFinancePage } from './pages/admin/AdminFinance.tsx';
import { AdminGrowthPage } from './pages/admin/AdminGrowth.tsx';

function AppRoutes() {
  const { toasts, dismissToast } = useApp();

  return (
    <>
      <Routes>
        {/* Customer Storefront Routes */}
        <Route path="/" element={<StoreLayout><HomePage /></StoreLayout>} />
        <Route path="/catalog" element={<StoreLayout><CatalogPage /></StoreLayout>} />
        <Route path="/products/:slug" element={<StoreLayout><ProductDetailPage /></StoreLayout>} />
        <Route path="/cart" element={<StoreLayout><CartPage /></StoreLayout>} />
        <Route path="/checkout" element={<StoreLayout><CheckoutPage /></StoreLayout>} />
        <Route path="/login" element={<StoreLayout><AuthPage /></StoreLayout>} />
        <Route path="/account" element={<StoreLayout><AccountPage /></StoreLayout>} />
        <Route path="/orders/:id" element={<StoreLayout><OrderDetailPage /></StoreLayout>} />
        <Route path="/about" element={<StoreLayout><AboutPage /></StoreLayout>} />
        <Route path="/contact" element={<StoreLayout><ContactPage /></StoreLayout>} />
        <Route path="/faq" element={<StoreLayout><FaqPage /></StoreLayout>} />
        <Route path="/shipping-policy" element={<StoreLayout><ShippingPolicyPage /></StoreLayout>} />
        <Route path="/refund-policy" element={<StoreLayout><RefundPolicyPage /></StoreLayout>} />
        <Route path="/privacy-policy" element={<StoreLayout><PrivacyPolicyPage /></StoreLayout>} />
        <Route path="/terms" element={<StoreLayout><TermsPage /></StoreLayout>} />
        <Route path="/support" element={<StoreLayout><SupportCenterPage /></StoreLayout>} />
        <Route path="/help" element={<StoreLayout><SupportCenterPage /></StoreLayout>} />

        {/* Owner / Admin Routes */}
        <Route path="/admin" element={<AdminGuard><AdminOverviewPage /></AdminGuard>} />
        <Route path="/admin/products" element={<AdminGuard><AdminProductsPage /></AdminGuard>} />
        <Route path="/admin/categories" element={<AdminGuard><AdminCategoriesPage /></AdminGuard>} />
        <Route path="/admin/orders" element={<AdminGuard><AdminOrdersPage /></AdminGuard>} />
        <Route path="/admin/orders/:id" element={<AdminGuard><AdminOrderDetailPage /></AdminGuard>} />
        <Route path="/admin/customers" element={<AdminGuard><AdminCustomersPage /></AdminGuard>} />
        <Route path="/admin/drivers" element={<AdminGuard><AdminDriversPage /></AdminGuard>} />
        <Route path="/admin/support" element={<AdminGuard><AdminSupportPage /></AdminGuard>} />
        <Route path="/admin/coupons" element={<AdminGuard><AdminCouponsPage /></AdminGuard>} />
        <Route path="/admin/reports" element={<AdminGuard><AdminReportsPage /></AdminGuard>} />
        <Route path="/admin/notifications" element={<AdminGuard><AdminNotificationsPage /></AdminGuard>} />
        <Route path="/admin/activity" element={<AdminGuard><AdminActivityPage /></AdminGuard>} />
        <Route path="/admin/fulfillment" element={<AdminGuard><AdminFulfillmentPage /></AdminGuard>} />
        <Route path="/admin/inventory" element={<AdminGuard><AdminInventoryOpsPage /></AdminGuard>} />
        <Route path="/admin/suppliers" element={<AdminGuard><AdminSuppliersPage /></AdminGuard>} />
        <Route path="/admin/finance" element={<AdminGuard><AdminFinancePage /></AdminGuard>} />
        <Route path="/admin/growth" element={<AdminGuard><AdminGrowthPage /></AdminGuard>} />
        <Route path="/admin/settings" element={<AdminGuard><AdminSettingsPage /></AdminGuard>} />

        {/* Fallback */}
        <Route
          path="*"
          element={
            <StoreLayout>
              <div className="mx-auto max-w-xl px-4 py-24 text-center">
                <h1 className="text-3xl font-extrabold text-ink">Page not found</h1>
                <p className="mt-2 text-sm text-text-secondary">The page you are looking for does not exist.</p>
                <Link to="/" className="mt-6 inline-block">
                  <Button>Return Home</Button>
                </Link>
              </div>
            </StoreLayout>
          }
        />
      </Routes>
      <ToastViewport toasts={toasts} dismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AppProvider>
          <SplashPreloader>
            <AppRoutes />
          </SplashPreloader>
        </AppProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}
