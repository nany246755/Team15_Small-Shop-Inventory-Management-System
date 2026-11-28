import test from 'node:test';
import assert from 'node:assert/strict';
import {
  draftItems, missingStep, outcome, returnable, unitsOf, valueOf,
} from '../../frontend/src/pages/sales/ReturnsManagement/returns.js';

test('returned and waiting units both reduce what can be returned', () => {
  assert.equal(returnable({ quantity: 5, returnedQuantity: 2, pendingQuantity: 1 }), 2);
});

test('the page says what is still missing, in order', () => {
  const sale = { items: [{ id: 'a', name: 'Milk', sellingPrice: '10.10', quantity: 3 }, { id: 'b', name: 'Tea', sellingPrice: '5.00', quantity: 1 }] };
  assert.match(missingStep(draftItems(sale, {}), '', false), /Choose the items/);
  assert.match(missingStep(draftItems(sale, { a: { quantity: 0 } }), '', false), /Choose the items/);
  const items = draftItems(sale, { a: { quantity: 2 } });
  assert.match(missingStep(items, '', false), /condition of Milk/);
  const ready = draftItems(sale, { a: { quantity: 2, condition: 'DAMAGED' } });
  assert.match(missingStep(ready, ' ', false), /reason/);
  assert.match(missingStep(ready, 'Broken', false), /Confirm/);
  assert.equal(missingStep(ready, 'Broken', true), '');
  assert.equal(valueOf(ready), 2020);
  assert.equal(unitsOf(ready), 2);
});

test('damaged items never go back to stock', () => {
  for (const condition of ['DAMAGED', 'EXPIRED']) {
    assert.match(outcome({ condition }, 'PROCESSED'), /Kept apart/);
  }
  assert.match(outcome({ condition: 'RESELLABLE' }, 'PROCESSED'), /Back in stock/);
  assert.match(outcome({ condition: 'RESELLABLE' }, 'REJECTED'), /did not change/);
});
