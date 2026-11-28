import { Navigate, Outlet, Route, Routes } from 'react-router';
import FullPageMessage from '../components/auth/FullPageMessage.jsx';
import NoAccess from '../components/auth/NoAccess.jsx';
import ProtectedRoute from '../components/auth/ProtectedRoute.jsx';
import AppShell from '../components/layout/AppShell.jsx';
import { PricingAccessProvider } from '../context/PricingAccessContext.jsx';
import { useAuth } from '../hooks/useAuth.js';
import LoginPage from '../pages/auth/Login/LoginPage.jsx';
import CashierDashboard from '../pages/dashboards/CashierDashboard/CashierDashboard.jsx';
import OwnerDashboard from '../pages/dashboards/OwnerDashboard/OwnerDashboard.jsx';
import ProductManagerDashboard from '../pages/dashboards/ProductManagerDashboard/ProductManagerDashboard.jsx';
import PurchaseOrdersReceiving from '../pages/inventory/PurchaseOrdersReceiving/PurchaseOrdersReceiving.jsx';
import ShopInventoryRequests from '../pages/inventory/ShopInventoryStockRequests/ShopInventoryRequests.jsx';
import StockCountsAudit from '../pages/inventory/StockCountsAudit/StockCountsAudit.jsx';
import StockTransfers from '../pages/inventory/StockTransfers/StockTransfers.jsx';
import WarehouseInventoryReorder from '../pages/inventory/WarehouseInventoryReorder/WarehouseInventoryReorder.jsx';
import ApprovalsCenter from '../pages/owner/OwnerApprovalsCenter/ApprovalsCenter.jsx';
import SettingsUserManagement from '../pages/owner/SettingsUserManagement/SettingsUserManagement.jsx';
import BulkRepricing from '../pages/products/BulkRepricing/BulkRepricing.jsx';
import ProductCatalogue from '../pages/products/ProductCatalogue/ProductCatalogue.jsx';
import ProductDetailsPricing from '../pages/products/ProductDetailsPricing/ProductDetailsPricing.jsx';
import CheckoutPOS from '../pages/sales/CheckoutPOS/CheckoutPOS.jsx';
import ProductAvailability from '../pages/sales/ProductAvailability/ProductAvailability.jsx';
import ProfitAnalyticsReports from '../pages/sales/ProfitAnalyticsReports/ProfitAnalyticsReports.jsx';
import ReturnApprovals from '../pages/sales/ReturnApprovals/ReturnApprovals.jsx';
import ReturnsManagement from '../pages/sales/ReturnsManagement/ReturnsManagement.jsx';
import SalesHistory from '../pages/sales/SalesHistory/SalesHistory.jsx';
import { homeFor } from './roleHome.js';
import '../styles/inventory-polish.css';

function StartPage() {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullPageMessage busy title="Signing you in…" />;
  return <Navigate to={status === 'signedIn' ? homeFor(user.role) : '/login'} replace />;
}

function DashboardEntry() {
  const { user } = useAuth();
  return user.role === 'CASHIER' ? <CashierDashboard /> : <Navigate to={homeFor(user.role)} replace />;
}

function WorkspaceLayout() {
  const { user, getAccessToken, signOut } = useAuth();

  return (
    <PricingAccessProvider isAuthenticated role={user.role} getAccessToken={getAccessToken}>
      <AppShell role={user.role} userName={user.name} onSignOut={signOut} />
    </PricingAccessProvider>
  );
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute roles={['OWNER', 'PRODUCT_MANAGER', 'CASHIER']}><WorkspaceLayout /></ProtectedRoute>}>
        <Route path="/dashboard" element={<DashboardEntry />} />
        <Route element={<div className="inventory-workspace"><Outlet /></div>}>
          <Route path="/inventory/shops" element={<ShopInventoryRequests />} />
          <Route path="/inventory/transfers" element={<StockTransfers />} />
          <Route path="/inventory/counts" element={<StockCountsAudit />} />
          <Route element={<ProtectedRoute roles={['OWNER', 'PRODUCT_MANAGER']} />}>
            <Route path="/inventory/warehouse" element={<WarehouseInventoryReorder />} />
            <Route path="/inventory/purchase-orders" element={<PurchaseOrdersReceiving />} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute roles={['CASHIER']} />}>
          <Route path="/sales/availability" element={<ProductAvailability />} />
          <Route path="/sales/checkout" element={<CheckoutPOS />} />
          <Route path="/sales/history" element={<SalesHistory />} />
          <Route path="/sales/returns" element={<ReturnsManagement />} />
        </Route>
        <Route element={<ProtectedRoute roles={['PRODUCT_MANAGER']} />}>
          <Route path="/dashboard/product-manager" element={<ProductManagerDashboard />} />
        </Route>
        <Route element={<ProtectedRoute roles={['OWNER', 'PRODUCT_MANAGER']} />}>
          <Route path="/products/catalogue" element={<ProductCatalogue />} />
          <Route path="/products/details" element={<ProductDetailsPricing />} />
          <Route path="/products/repricing" element={<BulkRepricing />} />
        </Route>
        <Route element={<ProtectedRoute roles={['OWNER']} />}>
          <Route path="/dashboard/owner" element={<OwnerDashboard />} />
          <Route path="/owner/approvals" element={<ApprovalsCenter />} />
          <Route path="/owner/settings" element={<SettingsUserManagement />} />
          <Route path="/sales/reports" element={<ProfitAnalyticsReports />} />
          <Route path="/owner/returns" element={<ReturnApprovals />} />
        </Route>
      </Route>
      <Route path="/no-access" element={<ProtectedRoute><NoAccess /></ProtectedRoute>} />
      <Route path="*" element={<StartPage />} />
    </Routes>
  );
}
