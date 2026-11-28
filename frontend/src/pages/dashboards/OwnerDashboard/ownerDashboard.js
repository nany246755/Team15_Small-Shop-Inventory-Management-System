// Labels for the Owner dashboard. Every number comes from the Sales API (/api/sales/reports/dashboard).

export const OWNER_PERIODS = {
  today: 'Today',
  week: '7 days',
  month: '30 days',
};

// The chart's slices: hours today, days for 7 days, the first day of each 5-day slice for 30 days.
export function sliceLabel(from, period, timeZone = 'Africa/Cairo') {
  const date = new Date(from);
  if (period === 'today') return date.toLocaleTimeString('en-US', { hour: 'numeric', timeZone });
  if (period === 'week') return date.toLocaleDateString('en-US', { weekday: 'short', timeZone });
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone });
}

// SALE_COMPLETED -> "Sale completed"
export function activityTitle(operation) {
  const words = String(operation ?? '').toLowerCase().replaceAll('_', ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : 'Activity';
}

// A time for today's actions, a short date for older ones.
export function activityTime(at, now = new Date(), timeZone = 'Africa/Cairo') {
  const day = (value) => new Date(value).toLocaleDateString('en-CA', { timeZone });
  const date = new Date(at);
  return day(at) === day(now)
    ? date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone })
    : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone });
}

// The shop with the highest net sales, or null when nothing was sold.
export function topShop(rows) {
  const best = [...(rows ?? [])].sort((a, b) => Number(b.netSales) - Number(a.netSales))[0];
  return best && Number(best.netSales) > 0 ? best : null;
}
