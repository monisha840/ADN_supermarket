import React, { Suspense, lazy, type ComponentType } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { StoreLayout } from './components/layout/StoreLayout.tsx';
import { Button, ToastViewport } from './components/ui/Primitives.tsx';
import { HomePage } from './pages/storefront/Home.tsx';
import { SplashPreloader } from './components/storefront/SplashPreloader.tsx';

// Route-level code splitting: each page below is downloaded the first time it is visited.
// After a new deploy, a tab still running the old version asks for page files that no longer exist.
// Reload once to pick up the new version instead of showing a broken page. The flag records which
// page caused the reload, so a page that is genuinely broken fails once instead of reloading forever.
const RELOAD_FLAG = 'yellomart:chunk-reload';

function lazyPage<M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M & string) {
  return lazy(async () => {
    try {
      const mod = await load();
      if (sessionStorage.getItem(RELOAD_FLAG) === name) sessionStorage.removeItem(RELOAD_FLAG);
      return { default: mod[name] as ComponentType<any> };
    } catch (err) {
      if (sessionStorage.getItem(RELOAD_FLAG) !== name) {
        sessionStorage.setItem(RELOAD_FLAG, name);
        window.location.reload();
        return new Promise<never>(() => {}); // keep showing the loader while the page reloads
      }
      throw err;
    }
  });
}

const CatalogPage = lazyPage(() => import('./pages/storefront/Catalog.tsx'), 'CatalogPage');
const ProductDetailPage = lazyPage(() => import('./pages/storefront/ProductDetail.tsx'), 'ProductDetailPage');
const CartPage = lazyPage(() => import('./pages/storefront/CartPage.tsx'), 'CartPage');
const CheckoutPage = lazyPage(() => import('./pages/storefront/CheckoutPage.tsx'), 'CheckoutPage');
const AuthPage = lazyPage(() => import('./pages/storefront/AuthPage.tsx'), 'AuthPage');
const AccountPage = lazyPage(() => import('./pages/storefront/AccountPage.tsx'), 'AccountPage');
const OrderDetailPage = lazyPage(() => import('./pages/storefront/OrderDetailPage.tsx'), 'OrderDetailPage');
const SupportCenterPage = lazyPage(() => import('./pages/storefront/SupportCenterPage.tsx'), 'SupportCenterPage');
const AboutPage = lazyPage(() => import('./pages/storefront/InfoPages.tsx'), 'AboutPage');
const DownloadAppPage = lazyPage(() => import('./components/storefront/AndroidAppPromo.tsx'), 'DownloadAppPage');
const ContactPage = lazyPage(() => import('./pages/storefront/InfoPages.tsx'), 'ContactPage');
const FaqPage = lazyPage(() => import('./pages/storefront/InfoPages.tsx'), 'FaqPage');
const PrivacyPolicyPage = lazyPage(() => import('./pages/storefront/InfoPages.tsx'), 'PrivacyPolicyPage');
const RefundPolicyPage = lazyPage(() => import('./pages/storefront/InfoPages.tsx'), 'RefundPolicyPage');
const ShippingPolicyPage = lazyPage(() => import('./pages/storefront/InfoPages.tsx'), 'ShippingPolicyPage');
const TermsPage = lazyPage(() => import('./pages/storefront/InfoPages.tsx'), 'TermsPage');
const AdminGuard = lazyPage(() => import('./pages/admin/AdminGuard.tsx'), 'AdminGuard');
const AdminOverviewPage = lazyPage(() => import('./pages/admin/AdminOverview.tsx'), 'AdminOverviewPage');
const AdminProductsPage = lazyPage(() => import('./pages/admin/AdminProducts.tsx'), 'AdminProductsPage');
const AdminCategoriesPage = lazyPage(() => import('./pages/admin/AdminCategories.tsx'), 'AdminCategoriesPage');
const AdminOrderDetailPage = lazyPage(() => import('./pages/admin/AdminOrders.tsx'), 'AdminOrderDetailPage');
const AdminOrdersPage = lazyPage(() => import('./pages/admin/AdminOrders.tsx'), 'AdminOrdersPage');
const AdminCustomersPage = lazyPage(() => import('./pages/admin/AdminCustomers.tsx'), 'AdminCustomersPage');
const AdminDriversPage = lazyPage(() => import('./pages/admin/AdminDrivers.tsx'), 'AdminDriversPage');
const AdminSupportPage = lazyPage(() => import('./pages/admin/AdminSupport.tsx'), 'AdminSupportPage');
const AdminCouponsPage = lazyPage(() => import('./pages/admin/AdminCoupons.tsx'), 'AdminCouponsPage');
const AdminReportsPage = lazyPage(() => import('./pages/admin/AdminReports.tsx'), 'AdminReportsPage');
const AdminActivityPage = lazyPage(() => import('./pages/admin/AdminOperations.tsx'), 'AdminActivityPage');
const AdminNotificationsPage = lazyPage(() => import('./pages/admin/AdminOperations.tsx'), 'AdminNotificationsPage');
const AdminSettingsPage = lazyPage(() => import('./pages/admin/AdminOperations.tsx'), 'AdminSettingsPage');
const AdminFulfillmentPage = lazyPage(() => import('./pages/admin/AdminFulfillment.tsx'), 'AdminFulfillmentPage');
const AdminInventoryOpsPage = lazyPage(() => import('./pages/admin/AdminInventoryOps.tsx'), 'AdminInventoryOpsPage');
const AdminSuppliersPage = lazyPage(() => import('./pages/admin/AdminSuppliers.tsx'), 'AdminSuppliersPage');
const AdminFinancePage = lazyPage(() => import('./pages/admin/AdminFinance.tsx'), 'AdminFinancePage');
const AdminGrowthPage = lazyPage(() => import('./pages/admin/AdminGrowth.tsx'), 'AdminGrowthPage');

function PageLoader() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Loading page">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-ink border-t-brand" />
    </div>
  );
}

class PageErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center" role="alert">
        <h1 className="text-xl font-bold text-ink">This page couldn’t load</h1>
        <p className="mt-2 text-sm text-text-secondary">Check your connection and try again.</p>
        <Button className="mt-6" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </div>
    );
  }
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <PageErrorBoundary>
      <Suspense fallback={<PageLoader />}>{children}</Suspense>
    </PageErrorBoundary>
  );
}

function AppRoutes() {
  const { toasts, dismissToast } = useApp();

  return (
    <>
      <Routes>
        {/* Customer Storefront Routes */}
        <Route path="/" element={<StoreLayout><HomePage /></StoreLayout>} />
        <Route path="/catalog" element={<StoreLayout><Page><CatalogPage /></Page></StoreLayout>} />
        <Route path="/products/:slug" element={<StoreLayout><Page><ProductDetailPage /></Page></StoreLayout>} />
        <Route path="/cart" element={<StoreLayout><Page><CartPage /></Page></StoreLayout>} />
        <Route path="/checkout" element={<StoreLayout><Page><CheckoutPage /></Page></StoreLayout>} />
        <Route path="/login" element={<StoreLayout><Page><AuthPage /></Page></StoreLayout>} />
        <Route path="/account" element={<StoreLayout><Page><AccountPage /></Page></StoreLayout>} />
        <Route path="/orders/:id" element={<StoreLayout><Page><OrderDetailPage /></Page></StoreLayout>} />
        <Route path="/about" element={<StoreLayout><Page><AboutPage /></Page></StoreLayout>} />
        <Route path="/contact" element={<StoreLayout><Page><ContactPage /></Page></StoreLayout>} />
        <Route path="/faq" element={<StoreLayout><Page><FaqPage /></Page></StoreLayout>} />
        <Route path="/shipping-policy" element={<StoreLayout><Page><ShippingPolicyPage /></Page></StoreLayout>} />
        <Route path="/refund-policy" element={<StoreLayout><Page><RefundPolicyPage /></Page></StoreLayout>} />
        <Route path="/privacy-policy" element={<StoreLayout><Page><PrivacyPolicyPage /></Page></StoreLayout>} />
        <Route path="/terms" element={<StoreLayout><Page><TermsPage /></Page></StoreLayout>} />
        <Route path="/support" element={<StoreLayout><Page><SupportCenterPage /></Page></StoreLayout>} />
        <Route path="/download" element={<StoreLayout><Page><DownloadAppPage /></Page></StoreLayout>} />
        <Route path="/help" element={<StoreLayout><Page><SupportCenterPage /></Page></StoreLayout>} />

        {/* Owner / Admin Routes */}
        <Route path="/admin" element={<Page><AdminGuard><AdminOverviewPage /></AdminGuard></Page>} />
        <Route path="/admin/products" element={<Page><AdminGuard><AdminProductsPage /></AdminGuard></Page>} />
        <Route path="/admin/categories" element={<Page><AdminGuard><AdminCategoriesPage /></AdminGuard></Page>} />
        <Route path="/admin/orders" element={<Page><AdminGuard><AdminOrdersPage /></AdminGuard></Page>} />
        <Route path="/admin/orders/:id" element={<Page><AdminGuard><AdminOrderDetailPage /></AdminGuard></Page>} />
        <Route path="/admin/customers" element={<Page><AdminGuard><AdminCustomersPage /></AdminGuard></Page>} />
        <Route path="/admin/drivers" element={<Page><AdminGuard><AdminDriversPage /></AdminGuard></Page>} />
        <Route path="/admin/support" element={<Page><AdminGuard><AdminSupportPage /></AdminGuard></Page>} />
        <Route path="/admin/coupons" element={<Page><AdminGuard><AdminCouponsPage /></AdminGuard></Page>} />
        <Route path="/admin/reports" element={<Page><AdminGuard><AdminReportsPage /></AdminGuard></Page>} />
        <Route path="/admin/notifications" element={<Page><AdminGuard><AdminNotificationsPage /></AdminGuard></Page>} />
        <Route path="/admin/activity" element={<Page><AdminGuard><AdminActivityPage /></AdminGuard></Page>} />
        <Route path="/admin/fulfillment" element={<Page><AdminGuard><AdminFulfillmentPage /></AdminGuard></Page>} />
        <Route path="/admin/inventory" element={<Page><AdminGuard><AdminInventoryOpsPage /></AdminGuard></Page>} />
        <Route path="/admin/suppliers" element={<Page><AdminGuard><AdminSuppliersPage /></AdminGuard></Page>} />
        <Route path="/admin/finance" element={<Page><AdminGuard><AdminFinancePage /></AdminGuard></Page>} />
        <Route path="/admin/growth" element={<Page><AdminGuard><AdminGrowthPage /></AdminGuard></Page>} />
        <Route path="/admin/settings" element={<Page><AdminGuard><AdminSettingsPage /></AdminGuard></Page>} />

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
