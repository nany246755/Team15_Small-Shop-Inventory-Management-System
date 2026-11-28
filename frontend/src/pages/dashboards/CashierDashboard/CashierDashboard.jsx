import { useCallback, useEffect, useRef, useState } from 'react';

import ActiveReservations from '../../../components/dashboards/cashier/ActiveReservations.jsx';
import CashierHeader from '../../../components/dashboards/cashier/CashierHeader.jsx';
import CashierQuickActions from '../../../components/dashboards/cashier/CashierQuickActions.jsx';
import CashierSummaryCards from '../../../components/dashboards/cashier/CashierSummaryCards.jsx';
import RecentSalesTable from '../../../components/dashboards/cashier/RecentSalesTable.jsx';
import ShopStockAlerts from '../../../components/dashboards/cashier/ShopStockAlerts.jsx';

import { useAuth } from '../../../hooks/useAuth.js';
import { getCashierDashboard } from '../../../services/cashierDashboardApi.js';
import Icon from '../../../components/ui/Icon.jsx';

function Loading() {
  return (
    <div
      role="status"
      className="grid gap-6"
      aria-label="Loading your dashboard"
    >
      <div className="h-44 animate-pulse rounded-3xl bg-midnight/90" />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((key) => (
          <div
            key={key}
            className="card h-32 animate-pulse"
          />
        ))}
      </div>

      <div className="card h-28 animate-pulse" />
    </div>
  );
}

// The cashier's start page.
// Opening it again (for example after a sale)
// always reads fresh numbers.

export default function CashierDashboard() {
  const { api } = useAuth();

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);

  const latest = useRef(0);

  const load = useCallback(async () => {
    const call = ++latest.current;

    setRefreshing(true);

    try {
      const next = await getCashierDashboard(api);

      if (call !== latest.current) {
        return;
      }

      setData(next);
      setUpdatedAt(new Date().toISOString());
      setError('');

    } catch (problem) {
      if (call === latest.current) {
        setError(
          problem.message || 'The dashboard could not be loaded.'
        );
      }

    } finally {
      if (call === latest.current) {
        setRefreshing(false);
      }
    }
  }, [api]);

  useEffect(() => {
    load();

    window.addEventListener('focus', load);

    return () => {
      window.removeEventListener('focus', load);
    };
  }, [load]);

  return (
    <main className="mx-auto grid max-w-[92rem] gap-6 px-4 py-6 sm:px-8">

      {/* Error message */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error/30 bg-white px-5 py-3.5 text-lg font-semibold text-error"
        >
          <span className="flex items-center gap-3">
            <Icon name="alert" />
            {error}
          </span>

          <button
            type="button"
            className="btn-outline text-midnight"
            onClick={load}
          >
            Try again
          </button>
        </div>
      )}

      {/* Dashboard loading and content */}
      {!data ? (
        !error && <Loading />
      ) : (
        <>
          {/* Cashier header */}
          <CashierHeader
            cashier={data.cashier}
            shop={data.shop}
            day={data.day}
            refreshing={refreshing}
            onRefresh={load}
            updatedAt={updatedAt}
          />

          {/* Summary cards */}
          <CashierSummaryCards today={data.today} />

          {/* Quick actions */}
          <CashierQuickActions />

          {/* Recent sales and stock information */}
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_26rem]">

            <RecentSalesTable
              sales={data.recentSales}
              day={data.day}
            />

            <div className="grid gap-6">

              <ActiveReservations
                reservations={data.reservations}
                timezone={data.day.timezone}
                onExpired={load}
              />

              <ShopStockAlerts
                alerts={data.stockAlerts}
              />

            </div>
          </div>
        </>
      )}
    </main>
  );
}
