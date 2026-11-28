import { AppError } from '../../../shared/errors/AppError.js';
import { DASHBOARD_PERIODS, toCsv, toSummary } from '../models/report.js';

export function createReportService({ pool, reports, timezone, clock }) {
  async function findShops(shopId) {
    const shops = await reports.findShops(pool);
    if (shopId && !shops.some(({ id }) => id === shopId)) throw new AppError(404, 'NOT_FOUND', 'This shop does not exist.');
    return shops;
  }

  const boundsOf = (month) => reports.findBounds(pool, { month, timezone, now: clock() });

  async function overview({ month, shopId }) {
    const [shops, { from, to, previousFrom, previousTo }] = await Promise.all([findShops(shopId), boundsOf(month)]);
    const [now, before] = await Promise.all([
      reports.sumByShop(pool, { from, to, shopId: null }),
      reports.sumByShop(pool, { from: previousFrom, to: previousTo, shopId }),
    ]);
    const byShop = new Map(now.map((row) => [row.shopId, row]));
    return {
      month, timezone,
      summary: toSummary(byShop.get(shopId)),
      previous: { from: previousFrom, to: previousTo, summary: toSummary(before.find((row) => row.shopId === null)) },
      shops: shops.map(({ id, name }) => ({ id, name, summary: toSummary(byShop.get(id)) })),
    };
  }

  async function products({ month, shopId }) {
    const [, { from, to }] = await Promise.all([findShops(shopId), boundsOf(month)]);
    const rows = await reports.sumByProduct(pool, { from, to, shopId });
    return rows.map(({ productId, name, sku, category, ...sums }) => ({ productId, name, sku, category, ...toSummary(sums) }));
  }

  async function trends({ endMonth, count, shopId }) {
    await findShops(shopId);
    const rows = await reports.sumByMonth(pool, { endMonth, count, timezone, shopId });
    return rows.map(({ month, ...sums }) => ({ month, ...toSummary(sums) }));
  }

  async function exportCsv({ month, shopId }) {
    const [shops, rows] = await Promise.all([findShops(shopId), products({ month, shopId })]);
    return toCsv(month, shops.find(({ id }) => id === shopId)?.name ?? 'All shops', rows);
  }

  // The Owner dashboard: real sales, profit, sale counts and low stock per shop, a chart and the latest activity.
  async function dashboard({ period, shopId }) {
    const shops = await findShops(shopId);
    const { days, step, count } = DASHBOARD_PERIODS[period];
    const { from, to } = await reports.findDayBounds(pool, { days, timezone, now: clock() });
    const [sums, sales, lowStock, slices, activity] = await Promise.all([
      reports.sumByShop(pool, { from, to, shopId: null }),
      reports.countSalesByShop(pool, { from, to }),
      reports.countLowStockByShop(pool),
      reports.sumBySlice(pool, { from, to, shopId, timezone, step, count }),
      reports.findActivity(pool, { shopId, limit: 6 }),
    ]);
    const sumOf = new Map(sums.map((row) => [row.shopId, row]));
    const countOf = (rows) => new Map(rows.map((row) => [row.shopId, row.count]));
    const salesOf = countOf(sales);
    const lowOf = countOf(lowStock);

    const byShop = shops.filter(({ id }) => !shopId || id === shopId).map(({ id, name }) => {
      const { netSales, grossProfit } = toSummary(sumOf.get(id));
      return { id, name, netSales, grossProfit, completedSales: salesOf.get(id) ?? 0, lowStock: lowOf.get(id) ?? 0 };
    });
    const { netSales, grossProfit, margin } = toSummary(sumOf.get(shopId ?? null));
    return {
      period, timezone, from, to,
      shops: shops.map(({ id, name }) => ({ id, name })),
      totals: {
        netSales, grossProfit, margin,
        completedSales: byShop.reduce((total, row) => total + row.completedSales, 0),
        lowStock: byShop.reduce((total, row) => total + row.lowStock, 0),
      },
      byShop,
      chart: slices,
      activity,
    };
  }

  return { overview, products, trends, exportCsv, dashboard };
}
