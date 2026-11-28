import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dayLabel, groupByDay, presetRange, returnedTotal, returnLabel, saleTotal, toInstants,
} from '../../frontend/src/pages/sales/SalesHistory/salesHistory.js';

// Filters, search and pages are tested on the real backend (tests/sales/backend/salesHistory.test.mjs).
const today = new Date(2026, 2, 1, 15, 30);

test('date presets cross a month boundary correctly', () => {
  assert.deepEqual(presetRange('today', today), { from: '2026-03-01', to: '2026-03-01' });
  assert.deepEqual(presetRange('yesterday', today), { from: '2026-02-28', to: '2026-02-28' });
  assert.deepEqual(presetRange('week', today), { from: '2026-02-23', to: '2026-03-01' });
  assert.deepEqual(presetRange('all', today), { from: '', to: '' });
});

test('the To day is included up to its last moment', () => {
  const { from, to } = toInstants({ from: '2026-03-01', to: '2026-03-01' });
  assert.equal(from, new Date(2026, 2, 1).toISOString());
  assert.equal(to, new Date(2026, 2, 2).toISOString());
  assert.deepEqual(toInstants({ from: '', to: '' }), { from: null, to: null });
});

test('day headings and grouping', () => {
  assert.equal(dayLabel('2026-03-01', today), 'Today');
  assert.equal(dayLabel('2026-02-28', today), 'Yesterday');
  assert.match(dayLabel('2026-02-20', today), /20 February 2026/);
  const at = (...parts) => ({ completedAt: new Date(...parts).toISOString() });
  const groups = groupByDay([at(2026, 2, 1, 0, 5), at(2026, 1, 28, 23, 55), at(2026, 1, 28, 9)]);
  assert.deepEqual(groups.map(([key, sales]) => [key, sales.length]), [['2026-03-01', 1], ['2026-02-28', 2]]);
});

test('a return never changes the original total', () => {
  const sale = { items: [{ sellingPrice: '10.10', quantity: 3, returnedQuantity: 1 }] };
  assert.equal(saleTotal(sale), 3030);
  assert.equal(returnedTotal(sale), 1010);
  assert.equal(returnLabel(sale), 'Partly returned');
  sale.items[0].returnedQuantity = 3;
  assert.equal(returnLabel(sale), 'Returned');
  assert.equal(saleTotal(sale), 3030);
});
