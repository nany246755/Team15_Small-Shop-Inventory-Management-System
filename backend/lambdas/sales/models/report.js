import { text } from './paging.js';
import { invalid, uuid } from './validation.js';

const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;

function month(value, name) {
  const found = text(value, name);
  if (!found || !MONTH.test(found)) throw invalid(`${name} must look like 2026-11.`);
  return found;
}

function shop(query) {
  const found = text(query.shopId, 'shopId');
  return found && uuid(found, 'shopId');
}

export const parseMonthQuery = (query) => ({ month: month(query.month, 'month'), shopId: shop(query) });

// Owner dashboard: today (6 slices of 4 hours), the last 7 days, or the last 30 days (6 slices of 5 days).
export const DASHBOARD_PERIODS = {
  today: { days: 1, step: '4 hours', count: 6 },
  week: { days: 7, step: '1 day', count: 7 },
  month: { days: 30, step: '5 days', count: 6 },
};

export function parseDashboardQuery(query) {
  const period = text(query.period, 'period') ?? 'week';
  if (!Object.hasOwn(DASHBOARD_PERIODS, period)) throw invalid('period must be today, week or month.');
  return { period, shopId: shop(query) };
}

export function parseTrendsQuery(query) {
  const count = text(query.count, 'count') ?? '6';
  if (!/^\d{1,2}$/.test(count) || Number(count) < 1 || Number(count) > 24) throw invalid('count must be between 1 and 24.');
  return { endMonth: month(query.endMonth, 'endMonth'), count: Number(count), shopId: shop(query) };
}

const cents = (value) => Math.round(Number(value) * 100);
const money = (value) => (value / 100).toFixed(2);
const NOTHING = { sales: '0', returns: '0', costSold: '0', costReturned: '0', damagedCost: '0', unitsSold: 0, unitsReturned: 0 };

// Gross profit before overhead = net sales - net cost, from the price and cost saved with each sale.
export function toSummary(row = NOTHING) {
  const netSales = cents(row.sales) - cents(row.returns);
  const cost = cents(row.costSold) - cents(row.costReturned);
  const grossProfit = netSales - cost;
  return {
    sales: money(cents(row.sales)),
    returns: money(cents(row.returns)),
    netSales: money(netSales),
    costSold: money(cents(row.costSold)),
    costReturned: money(cents(row.costReturned)),
    cost: money(cost),
    grossProfit: money(grossProfit),
    margin: netSales > 0 ? ((grossProfit / netSales) * 100).toFixed(2) : null,
    unitsSold: row.unitsSold,
    unitsReturned: row.unitsReturned,
    damagedCost: money(cents(row.damagedCost)),
  };
}

// A name starting with = + - or @ would run as a formula in a spreadsheet.
const cell = (value) => `"${String(value).replace(/^([=+\-@\t\r])/, "'$1").replaceAll('"', '""')}"`;

export function toCsv(monthName, shopName, rows) {
  const head = ['Month', 'Shop', 'SKU', 'Product', 'Units sold', 'Units returned', 'Sales', 'Returns', 'Net sales', 'Net cost', 'Gross profit', 'Gross margin %'];
  const body = rows.map((row) => [
    cell(monthName), cell(shopName), cell(row.sku), cell(row.name), row.unitsSold, row.unitsReturned,
    row.sales, row.returns, row.netSales, row.cost, row.grossProfit, row.margin ?? '',
  ]);
  // The mark at the start makes Excel read Arabic names correctly.
  return `\uFEFF${[head.map(cell), ...body].map((row) => row.join(',')).join('\r\n')}\r\n`;
}
