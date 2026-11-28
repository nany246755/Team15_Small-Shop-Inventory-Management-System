import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createSalesApp } from '../../../backend/lambdas/sales/handler/app.js';
import { addProduct, addReturn, addSale, addShop, addUser, openTestDatabase, startServer } from './support/testDatabase.mjs';

const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);

// 15 December 2026, 12:00 in Cairo (UTC+2 in winter).
const now = new Date('2026-12-15T10:00:00Z');
let server; let owner; let milk;
let north; let south; // two shops, each with its own cashier
before(async () => {
  if (!pool) return;
  server = await startServer(createSalesApp({ pool, verifyToken: async (sub) => ({ sub }), clock: () => now }));
  owner = await addUser(pool, 'OWNER');
  milk = await addProduct(pool);
  north = await shop('North');
  south = await shop('South');

  // North: today 2 x 50 (cost 30 each) at 12:30 Cairo, and 1 of them returned today. Yesterday evening: 1 x 20.
  const today = await addSale(pool, { shopId: north.id, cashierId: north.cashier.id, at: '2026-12-15T10:30:00Z', items: [[milk, 2, '50.00', '30.0000']] });
  await addReturn(pool, { saleId: today.id, cashierId: north.cashier.id, ownerId: owner.id, state: 'PROCESSED', items: [[today.itemIds[0], 1]], processedAt: '2026-12-15T11:00:00Z' });
  await addSale(pool, { shopId: north.id, cashierId: north.cashier.id, at: '2026-12-14T21:30:00Z', items: [[milk, 1, '20.00', '10.0000']] });
  // South: 3 days ago, 1 x 100 (cost 60). And an unfinished sale that must never count.
  await addSale(pool, { shopId: south.id, cashierId: south.cashier.id, at: '2026-12-12T09:00:00Z', items: [[milk, 1, '100.00', '60.0000']] });
  await addSale(pool, { shopId: south.id, cashierId: south.cashier.id, at: '2026-12-15T09:00:00Z', status: 'PENDING', items: [[milk, 9, '100.00', '60.0000']] });
});
after(async () => {
  await server?.close();
  await pool?.end();
});

async function shop(name) {
  const id = await addShop(pool);
  await pool.query('UPDATE branches SET name = $2 WHERE id = $1', [id, name]);
  return { id, cashier: await addUser(pool, 'CASHIER', id) };
}
const dashboard = async (query = {}, user = owner) => server.call(user, 'GET', `/api/sales/reports/dashboard?${new URLSearchParams(query)}`);
const ok = async (query) => {
  const response = await dashboard(query);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body;
};
const row = (body, shopId) => body.byShop.find((entry) => entry.id === shopId);

dbTest('today counts only today in Cairo, after returns, and never unfinished sales', async () => {
  const body = await ok({ period: 'today' });
  assert.equal(body.from, '2026-12-14T22:00:00.000Z');
  assert.equal(body.to, '2026-12-15T22:00:00.000Z');
  // North: 100 sold - 50 returned = 50; cost 60 - 30 = 30; profit 20. The 23:30 sale yesterday is not today.
  assert.deepEqual(row(body, north.id), { id: north.id, name: 'North', netSales: '50.00', grossProfit: '20.00', completedSales: 1, lowStock: row(body, north.id).lowStock });
  assert.equal(row(body, south.id).netSales, '0.00');
  assert.equal(row(body, south.id).completedSales, 0, 'the pending sale does not count');
  assert.equal(body.totals.netSales, '50.00');
  assert.equal(body.totals.grossProfit, '20.00');
  assert.equal(body.totals.margin, '40.00');
  assert.equal(body.totals.completedSales, 1);
});

dbTest('the last 7 days include every shop', async () => {
  const body = await ok({ period: 'week' });
  assert.equal(row(body, north.id).netSales, '70.00');
  assert.equal(row(body, north.id).completedSales, 2);
  assert.equal(row(body, south.id).netSales, '100.00');
  assert.equal(body.totals.netSales, '170.00');
  assert.equal(body.totals.completedSales, 3);
  assert.ok([north.id, south.id].every((id) => body.shops.some((entry) => entry.id === id)));
});

dbTest('the chart splits the period into equal slices that add up to the total', async () => {
  const today = await ok({ period: 'today' });
  assert.equal(today.chart.length, 6);
  assert.equal(new Date(today.chart[0].from).toISOString(), '2026-12-14T22:00:00.000Z', 'midnight in Cairo');
  // 12:30 sale and 13:00 return both fall in the 12:00-16:00 slice.
  assert.deepEqual(today.chart.map(({ netSales }) => netSales), ['0.00', '0.00', '0.00', '50.00', '0.00', '0.00']);

  const week = await ok({ period: 'week' });
  assert.equal(week.chart.length, 7);
  const sum = week.chart.reduce((total, { netSales }) => total + Math.round(Number(netSales) * 100), 0);
  assert.equal(sum, 17000);
  assert.equal((await ok({ period: 'month' })).chart.length, 6);
});

dbTest('choosing a shop shows only that shop, in the totals and the chart', async () => {
  const body = await ok({ period: 'week', shopId: south.id });
  assert.deepEqual(body.byShop.map(({ id }) => id), [south.id]);
  assert.equal(body.totals.netSales, '100.00');
  assert.equal(body.totals.completedSales, 1);
  assert.ok(body.shops.length >= 2, 'the shop list for the filter stays complete');
  assert.equal(body.chart.reduce((total, { netSales }) => total + Number(netSales), 0), 100);
});

dbTest('low stock follows the reorder point in each shop', async () => {
  const before = row(await ok(), north.id).lowStock;
  const soap = await addProduct(pool, north.id, 10);
  await pool.query('UPDATE products SET reorder_point = 5 WHERE id = $1', [soap]);
  assert.equal(row(await ok(), north.id).lowStock, before, '10 in stock is above the reorder point of 5');
  await pool.query('UPDATE branch_stock_balances SET on_hand = 3 WHERE branch_id = $1 AND product_id = $2', [north.id, soap]);
  assert.equal(row(await ok(), north.id).lowStock, before + 1);
});

dbTest('recent activity is the latest audited actions, newest first, without private details', async () => {
  await pool.query(
    `INSERT INTO audit_log (actor_id, branch_id, operation, entity_type, metadata, created_at) VALUES
       ($1, $2, 'SALE_COMPLETED', 'SALE', '{"secret": 1}', NOW() - INTERVAL '2 minutes'),
       ($1, $3, 'RETURN_PROCESSED', 'SALE_RETURN', '{}', NOW() - INTERVAL '1 minute')`,
    [north.cashier.id, north.id, south.id],
  );
  const all = await ok();
  assert.deepEqual(all.activity.slice(0, 2).map(({ operation, shopName }) => [operation, shopName]), [['RETURN_PROCESSED', 'South'], ['SALE_COMPLETED', 'North']]);
  assert.equal(all.activity[0].actorName, 'Test CASHIER');
  assert.doesNotMatch(JSON.stringify(all.activity), /secret|metadata/);
  const northOnly = await ok({ shopId: north.id });
  assert.ok(northOnly.activity.every(({ shopName }) => shopName === 'North'));
});

dbTest('only the Owner can open it, and bad filters are refused', async () => {
  const cashier = await dashboard({}, north.cashier);
  assert.equal(cashier.status, 403);
  const badPeriod = await dashboard({ period: 'year' });
  assert.equal(badPeriod.status, 400);
  assert.equal(badPeriod.body.error.code, 'VALIDATION_ERROR');
  assert.equal((await dashboard({ shopId: 'nope' })).status, 400);
  assert.equal((await dashboard({ shopId: '00000000-0000-4000-8000-000000000000' })).status, 404);
});
