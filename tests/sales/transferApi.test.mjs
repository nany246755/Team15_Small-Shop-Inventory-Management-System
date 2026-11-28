import test from 'node:test';
import assert from 'node:assert/strict';
import { createTransferApi, fullReceipt, nextActions, transferItems } from '../../frontend/src/pages/inventory/StockTransfers/transferApi.js';

test('each transfer step offers the Owner the right next action', () => {
  assert.deepEqual(['DRAFT', 'APPROVED', 'DISPATCHED', 'PARTIAL', 'RECEIVED', 'COMPLETED', 'REJECTED'].map(nextActions),
    [['approve', 'reject'], ['dispatch'], ['receive'], ['receive'], ['complete'], [], []]);
});

test('the form sends only real quantities, never more than available', () => {
  const stock = [{ id: 'a', name: 'Shampoo', available: 90 }, { id: 'b', name: 'Soap', available: 35 }];
  assert.deepEqual(transferItems(stock, { a: '20', b: '' }), [{ productId: 'a', quantity: 20 }]);
  assert.throws(() => transferItems(stock, { b: '36' }), /Only 35 of Soap/);
  assert.throws(() => transferItems(stock, { a: '0', b: '1.5' }), /at least one product/);
});

test('receiving everything takes what was dispatched, with nothing lost', () => {
  assert.deepEqual(fullReceipt({ items: [{ productId: 'a', dispatchedQty: 20 }] }), { items: [{ productId: 'a', totalReceivedQty: 20, totalLostQty: 0 }] });
});

test('actions go to the Inventory backend with the sign-in token, and errors are readable', async () => {
  const sent = [];
  const answers = [[201, { id: 't1', status: 'DRAFT' }], [200, { status: 'APPROVED' }], [409, { error: 'Insufficient available global stock' }], ['offline']];
  const fetchImpl = async (url, options) => {
    sent.push({ url, method: options.method, auth: options.headers.Authorization, body: options.body });
    const [status, body] = answers.shift();
    if (status === 'offline') throw new TypeError('Failed to fetch');
    return { ok: status < 400, status, json: async () => body };
  };
  const api = createTransferApi(async () => 'tok', fetchImpl);
  assert.equal((await api.create({ requestId: 'r' })).status, 'DRAFT');
  await api.approve({ id: 't1' });
  await assert.rejects(api.dispatch({ id: 't1' }), /Insufficient available global stock/);
  await assert.rejects(api.complete({ id: 't1' }), /cannot be reached/);
  assert.deepEqual(sent.map(({ url, method, auth }) => [url, method, auth]), [
    ['/api/inventory/stock-transfers', 'POST', 'Bearer tok'],
    ['/api/inventory/stock-transfers/t1/review', 'PATCH', 'Bearer tok'],
    ['/api/inventory/stock-transfers/t1/dispatch', 'POST', 'Bearer tok'],
    ['/api/inventory/stock-transfers/t1/complete', 'POST', 'Bearer tok'],
  ]);
  assert.equal(sent[1].body, '{"action":"approve"}');
});
