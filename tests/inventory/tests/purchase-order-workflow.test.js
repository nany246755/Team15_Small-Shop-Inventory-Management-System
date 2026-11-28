
import test from "node:test";
import assert from "node:assert/strict";

import {
  validateOrderAction,
  validateReceivingInput,
} from "../../../backend/lambdas/inventory/services/purchase-order-workflow.service.js";

const orderId =
  "00000000-0000-4000-8000-000000000001";

const productId =
  "00000000-0000-4000-8000-000000000002";

test("Accepts a valid approval", () => {
  const result = validateOrderAction(orderId, {
    action: "approve",
  });

  assert.equal(result.action, "approve");
});

test("Rejects unknown order actions", () => {
  assert.throws(
    () => validateOrderAction(orderId, {
      action: "delete",
    }),
    /Invalid purchase order action/
  );
});

test("Requires a rejection reason", () => {
  assert.throws(
    () => validateOrderAction(orderId, {
      action: "reject",
    }),
    /rejection reason/
  );
});

test("Accepts cumulative receiving quantities", () => {
  const result = validateReceivingInput(orderId, {
    items: [{
      productId,
      totalReceivedQty: 5,
    }],
  });

  assert.equal(
    result.items[0].totalReceivedQty,
    5
  );
});

test("Rejects negative received quantities", () => {
  assert.throws(
    () => validateReceivingInput(orderId, {
      items: [{
        productId,
        totalReceivedQty: -2,
      }],
    }),
    /Invalid total received quantity/
  );
});

test("Rejects duplicate receiving products", () => {
  assert.throws(
    () => validateReceivingInput(orderId, {
      items: [
        { productId, totalReceivedQty: 3 },
        { productId, totalReceivedQty: 5 },
      ],
    }),
    /Duplicate receiving products/
  );
});

const BASE =
  process.env.INVENTORY_TEST_BASE_URL ||
  "http://localhost:4002";

test("Approval route requires authentication", async () => {
  const response = await fetch(
    `${BASE}/api/inventory/purchase-orders/${orderId}/status`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "approve",
      }),
    }
  );

  assert.equal(response.status, 401);
});

test("Receiving route requires authentication", async () => {
  const response = await fetch(
    `${BASE}/api/inventory/purchase-orders/${orderId}/receive`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        items: [{
          productId,
          totalReceivedQty: 5,
        }],
      }),
    }
  );

  assert.equal(response.status, 401);
});
