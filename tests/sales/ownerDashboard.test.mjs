import test from 'node:test';
import assert from 'node:assert/strict';
import { activityTime, activityTitle, sliceLabel, topShop } from '../../frontend/src/pages/dashboards/OwnerDashboard/ownerDashboard.js';
import { createSalesApi } from '../../frontend/src/services/salesApi.js';

test('chart labels follow the period, in Cairo time', () => {
  // 22:00 UTC on 14 December is midnight on 15 December in Cairo.
  assert.equal(sliceLabel('2026-12-14T22:00:00Z', 'today'), '12 AM');
  assert.equal(sliceLabel('2026-12-15T10:00:00Z', 'today'), '12 PM');
  assert.equal(sliceLabel('2026-12-14T22:00:00Z', 'week'), 'Tue');
  assert.equal(sliceLabel('2026-12-14T22:00:00Z', 'month'), '15 Dec');
});

test('activity reads as words, with a time today and a date before', () => {
  assert.equal(activityTitle('SALE_COMPLETED'), 'Sale completed');
  assert.equal(activityTitle('RETURN_PROCESSED'), 'Return processed');
  assert.equal(activityTitle(''), 'Activity');
  const now = new Date('2026-12-15T10:00:00Z');
  assert.equal(activityTime('2026-12-15T08:05:00Z', now), '10:05 AM');
  assert.equal(activityTime('2026-12-13T08:05:00Z', now), '13 Dec');
});

test('the leading shop is the one with the most net sales, or none when nothing sold', () => {
  assert.equal(topShop([{ name: 'A', netSales: '10.00' }, { name: 'B', netSales: '25.50' }]).name, 'B');
  assert.equal(topShop([{ name: 'A', netSales: '0.00' }]), null);
  assert.equal(topShop([]), null);
});

test('the dashboard asks the Sales API for the chosen period and shop', async () => {
  const calls = [];
  const api = createSalesApi({ get: async (path, query) => { calls.push([path, query]); return { ok: true }; } });
  assert.deepEqual(await api.getOwnerDashboard({ period: 'today', shopId: 's1' }), { ok: true });
  assert.deepEqual(calls, [['/sales/reports/dashboard', { period: 'today', shopId: 's1' }]]);
});
