import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { publishSalesEvents, toEventBridge, waitBeforeRetry } from '../../../backend/lambdas/sales/events/publisherService.js';
import { openTestDatabase } from './support/testDatabase.mjs';

const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);
after(() => pool?.end());

const query = (sql, values) => pool.query(sql, values);
const addEvent = async (type, payload = { saleId: randomUUID() }) => (await pool.query(
  'INSERT INTO outbox_events (event_type, aggregate_id, payload) VALUES ($1, $2, $3) RETURNING id', [type, randomUUID(), payload])).rows[0].id;
const row = async (id) => (await pool.query('SELECT published_at, attempt_count, last_error, next_attempt_at > NOW() AS waiting FROM outbox_events WHERE id = $1', [id])).rows[0];
// A pretend EventBridge that accepts everything and remembers what it got.
const accepting = (sent) => async (entries) => { sent.push(...entries); return { Entries: entries.map(() => ({ EventId: randomUUID() })) }; };

beforeEach(async () => { if (pool) await pool.query('DELETE FROM outbox_events'); });

test('each event becomes an EventBridge entry from team15.sales', () => {
  const entry = toEventBridge({ id: 'e1', event_type: 'SaleCompleted', aggregate_id: 's1', branch_id: 'b1', payload: { total: '10.00' }, created_at: '2026-11-28T10:00:00Z' }, 'team15-sales');
  assert.equal(entry.Source, 'team15.sales');
  assert.equal(entry.DetailType, 'SaleCompleted');
  assert.equal(entry.EventBusName, 'team15-sales');
  assert.deepEqual(JSON.parse(entry.Detail), { eventId: 'e1', eventType: 'SaleCompleted', aggregateId: 's1', shopId: 'b1', payload: { total: '10.00' } });
  assert.throws(() => toEventBridge({ event_type: 'PRODUCT_PRICE_CHANGED' }, 'x'), /not a Sales event/);
});

test('waits longer after each failed try, up to 5 minutes', () => {
  assert.deepEqual([1, 2, 3, 10].map(waitBeforeRetry), [5, 10, 20, 300]);
});

dbTest('sends Sales events once and leaves Products and Inventory events alone', async () => {
  const sale = await addEvent('SaleCompleted');
  const ret = await addEvent('ReturnRequested');
  const price = await addEvent('PRODUCT_PRICE_CHANGED');
  const sent = [];

  assert.deepEqual(await publishSalesEvents({ query, putEvents: accepting(sent), eventBusName: 'team15-sales' }), { claimed: 2, published: 2, retry: 0 });
  assert.deepEqual(sent.map((entry) => entry.DetailType).sort(), ['ReturnRequested', 'SaleCompleted']);
  assert.ok((await row(sale)).published_at);
  assert.ok((await row(ret)).published_at);
  assert.equal((await row(price)).published_at, null, "Nany's event is hers to send");

  // Running again finds nothing new: no event is sent twice.
  assert.deepEqual(await publishSalesEvents({ query, putEvents: accepting(sent), eventBusName: 'team15-sales' }), { claimed: 0, published: 0, retry: 0 });
});

dbTest('when EventBridge is down, the event waits and is tried again later', async () => {
  const id = await addEvent('SaleCompleted');
  const down = async () => { throw Object.assign(new Error('no'), { name: 'ServiceUnavailable' }); };
  assert.deepEqual(await publishSalesEvents({ query, putEvents: down, eventBusName: 'team15-sales' }), { claimed: 1, published: 0, retry: 1 });
  const after1 = await row(id);
  assert.equal(after1.published_at, null);
  assert.equal(after1.attempt_count, 1);
  assert.equal(after1.last_error, 'ServiceUnavailable');
  assert.equal(after1.waiting, true, 'not tried again straight away');
});

dbTest('when EventBridge refuses one event of two, only that one is retried', async () => {
  const first = await addEvent('SaleCompleted');
  const second = await addEvent('ReturnProcessed');
  const half = async (entries) => ({ Entries: entries.map((entry, index) => (index === 0 ? { EventId: 'ok' } : { ErrorCode: 'ThrottlingException' })) });
  assert.deepEqual(await publishSalesEvents({ query, putEvents: half, eventBusName: 'team15-sales' }), { claimed: 2, published: 1, retry: 1 });
  assert.ok((await row(first)).published_at);
  assert.equal((await row(second)).last_error, 'ThrottlingException');
});

dbTest('two publishers at the same time never take the same event', async () => {
  for (let index = 0; index < 6; index += 1) await addEvent('SaleCompleted');
  const sent = [];
  await Promise.all([1, 2].map(() => publishSalesEvents({ query, putEvents: accepting(sent), eventBusName: 'team15-sales', limit: 4 })));
  const ids = sent.map((entry) => JSON.parse(entry.Detail).eventId);
  assert.equal(ids.length, 6);
  assert.equal(new Set(ids).size, 6);
});
