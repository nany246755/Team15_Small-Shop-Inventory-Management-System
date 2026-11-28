import test from 'node:test';
import assert from 'node:assert/strict';
import { axisNumber, change, periodLabel, scale, sortRows } from '../../frontend/src/pages/sales/ProfitAnalyticsReports/reports.js';

// The profit maths itself is tested on the real backend (tests/sales/backend/reports.test.mjs).

test('the backend\'s text dates are labelled in the shop\'s timezone', () => {
  // 1 October 00:00 to 28 October 00:00 in Cairo (UTC+3 in October 2026).
  const previous = { from: '2026-09-30T21:00:00.000Z', to: '2026-10-27T21:00:00.000Z' };
  assert.equal(periodLabel(previous, 'Africa/Cairo'), '1–27 Oct');
  assert.equal(periodLabel(previous, 'UTC'), '30–27 Sep', 'the wrong timezone gives the wrong days');
});

test('chart scale, change and sorting', () => {
  assert.deepEqual(scale([0, 9200]).ticks, [0, 2500, 5000, 7500, 10000]);
  const mixed = scale([-300, 900]);
  assert.ok(mixed.min <= -300 && mixed.max >= 900 && mixed.ticks.includes(0));
  assert.ok(scale([0, 0]).max > 0);
  assert.equal(axisNumber(7500, 8000), '7,500');
  assert.equal(axisNumber(7500, 10000), '7.5K');
  assert.equal(change('110', '100'), 10);
  assert.equal(change('5', '0'), null);
  const rows = [{ name: 'B', margin: null }, { name: 'A', margin: '-5' }, { name: 'C', margin: '20' }];
  assert.deepEqual(sortRows(rows, 'margin', true).map((row) => row.name), ['C', 'A', 'B']);
  assert.deepEqual(sortRows(rows, 'name', false).map((row) => row.name), ['A', 'B', 'C']);
});
