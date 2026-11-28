import { toCents } from '../../sales/shared/money.js';
import { clockTime, dayOf } from '../../../components/dashboards/dashboardDateTime.js';

export { clockTime, longDate } from '../../../components/dashboards/dashboardDateTime.js';

export const HOLD_MINUTES = 10;

export const receiptNumber = (id) => `#${id.slice(0, 8).toUpperCase()}`;
export const holdReference = (id) => `H-${id.slice(0, 6).toUpperCase()}`;
export const centsOf = toCents;

export function saleWhen(iso, { date, timezone }) {
  const day = dayOf(iso, timezone);
  const label = day === date ? 'Today' : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: timezone });
  return `${label}, ${clockTime(iso, timezone)}`;
}

// Time left on a hold, never below zero. The backend decides when it really ends.
export function timeLeft(expiresAt, now) {
  const ms = Math.max(0, Date.parse(expiresAt) - now);
  const seconds = Math.ceil(ms / 1000);
  return { ms, label: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, urgent: ms > 0 && ms <= 2 * 60 * 1000 };
}

export const SALE_STATUS = {
  COMPLETED: { label: 'Completed', className: 'bg-stock/10 text-stock' },
  PARTIALLY_RETURNED: { label: 'Partly returned', className: 'bg-marigold-wash text-midnight' },
  REFUNDED: { label: 'Refunded', className: 'bg-counter text-muted' },
};

export const STOCK_STATUS = {
  OUT_OF_STOCK: { label: 'Out of stock', className: 'bg-error/10 text-error', dot: 'bg-error' },
  LOW_STOCK: { label: 'Low stock', className: 'bg-marigold-wash text-midnight', dot: 'bg-marigold' },
  IN_STOCK: { label: 'In stock', className: 'bg-stock/10 text-stock', dot: 'bg-stock' },
};

// The same rule as the backend: at or below the reorder point is low, nothing left is out.
export function stockStatus({ available, reorderPoint }) {
  if (available <= 0) return 'OUT_OF_STOCK';
  return available <= (reorderPoint ?? 0) ? 'LOW_STOCK' : 'IN_STOCK';
}

export function greeting(name) {
  const clean = String(name ?? '').trim();
  return clean ? `Welcome back, ${clean}!` : 'Welcome back!';
}
