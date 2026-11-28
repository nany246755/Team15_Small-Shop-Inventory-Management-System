import test from 'node:test';
import assert from 'node:assert/strict';
import { greeting, holdReference, longDate, receiptNumber, saleWhen, stockStatus, timeLeft } from '../../frontend/src/pages/dashboards/CashierDashboard/cashierDashboard.js';

test('the header uses the signed-in name and the shop\'s date', () => {
  assert.equal(greeting('Ahmed'), 'Welcome back, Ahmed!');
  assert.equal(greeting('  '), 'Welcome back!');
  assert.equal(longDate('2026-11-24'), 'Tuesday, 24 November 2026');
});

test('sale times are in the shop\'s timezone, and today says Today', () => {
  const day = { date: '2026-11-24', timezone: 'Africa/Cairo' };
  assert.equal(saleWhen('2026-11-23T22:30:00Z', day), 'Today, 00:30', 'after midnight in Cairo, still the 23rd in UTC');
  assert.equal(saleWhen('2026-11-23T21:59:00Z', day), '23 Nov, 23:59');
  assert.equal(receiptNumber('1a2b3c4d-0000'), '#1A2B3C4D');
  assert.equal(holdReference('9f8e7d6c'), 'H-9F8E7D');
});

test('the countdown never goes below zero and turns urgent in the last two minutes', () => {
  const end = '2026-11-24T10:10:00Z';
  assert.deepEqual(timeLeft(end, Date.parse('2026-11-24T10:00:00Z')), { ms: 600000, label: '10:00', urgent: false });
  assert.equal(timeLeft(end, Date.parse('2026-11-24T10:08:30Z')).label, '1:30');
  assert.equal(timeLeft(end, Date.parse('2026-11-24T10:08:30Z')).urgent, true);
  assert.deepEqual(timeLeft(end, Date.parse('2026-11-24T10:11:00Z')), { ms: 0, label: '0:00', urgent: false });
});

test('stock status follows the reorder point, like the backend', () => {
  assert.equal(stockStatus({ available: 0, reorderPoint: 5 }), 'OUT_OF_STOCK');
  assert.equal(stockStatus({ available: -1, reorderPoint: 0 }), 'OUT_OF_STOCK');
  assert.equal(stockStatus({ available: 5, reorderPoint: 5 }), 'LOW_STOCK');
  assert.equal(stockStatus({ available: 6, reorderPoint: 5 }), 'IN_STOCK');
  assert.equal(stockStatus({ available: 3 }), 'IN_STOCK');
});
