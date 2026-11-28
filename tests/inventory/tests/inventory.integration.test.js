
import test from "node:test";
import assert from "node:assert/strict";

const BASE_URL =
  process.env.INVENTORY_TEST_BASE_URL ??
  "http://localhost:4002";

const LOCATION = "CENTRAL_WAREHOUSE";

test("Product Manager Inventory summary requires authentication", async () => {
  const response = await fetch(`${BASE_URL}/api/inventory/dashboard/product-manager`);
  assert.equal(response.status, 401);
});

// TEST 1 — Backend health
test("Inventory backend health check", async () => {
  const response = await fetch(`${BASE_URL}/health`);

  assert.equal(response.status, 200);

  const data = await response.json();

  assert.equal(data.status, "ok");
  assert.equal(data.module, "inventory");
});

// TEST 2 — Warehouse stock API
test("Warehouse stock returns valid data", async () => {
  const response = await fetch(
    `${BASE_URL}/api/inventory/locations/${LOCATION}/stock`
  );

  assert.equal(response.status, 200);

  const data = await response.json();

  assert.equal(data.locationCode, LOCATION);
  assert.ok(data.summary);
  assert.ok(Array.isArray(data.products));

  const {
    totalProducts,
    availableUnits,
    lowStockCount,
    outOfStockCount,
  } = data.summary;

  assert.equal(totalProducts, data.products.length);

  let availableTotal = 0;
  let lowStockTotal = 0;
  let outOfStockTotal = 0;

  for (const product of data.products) {
    assert.ok(product.sku);
    assert.ok(product.name);

    assert.equal(
      product.available,
      product.onHand - product.reserved
    );

    assert.ok(product.available >= 0);

    availableTotal += product.available;

    if (product.status === "Low Stock") {
      lowStockTotal++;
    }

    if (product.status === "Out of Stock") {
      outOfStockTotal++;
    }
  }

  assert.equal(availableUnits, availableTotal);
  assert.equal(lowStockCount, lowStockTotal);
  assert.equal(outOfStockCount, outOfStockTotal);
});

// TEST 3 — Replenishment API
test("Replenishment API returns valid recommendations", async () => {
  const url =
    `${BASE_URL}/api/inventory/replenishment` +
    `?locationCode=${LOCATION}`;

  const response = await fetch(url);

  assert.equal(response.status, 200);

  const data = await response.json();

  assert.equal(data.locationCode, LOCATION);

  assert.ok(
    ["CALCULATED", "PARTIAL_DATA"].includes(
      data.calculationStatus
    )
  );

  assert.equal(data.demandWindowDays, 30);
  assert.equal(data.safetyBufferDays, 7);

  assert.ok(Array.isArray(data.recommendations));

  for (const product of data.recommendations) {
    assert.ok(product.productId);
    assert.ok(product.sku);

    assert.ok(
      ["Low Stock", "Out of Stock"].includes(
        product.status
      )
    );

    if (product.planningStatus === "READY") {
      assert.ok(
        Number.isSafeInteger(product.suggestedQty)
      );

      assert.ok(product.suggestedQty >= 0);
    } else {
      assert.equal(product.suggestedQty, null);
    }
  }
});

// TEST 4 — Unknown warehouse handling
test("Unknown warehouse returns a safe response", async () => {
  const unknownLocation = "ZTEST_UNKNOWN_WAREHOUSE";

  const response = await fetch(
    `${BASE_URL}/api/inventory/locations/${unknownLocation}/stock`
  );

  const body = await response.json();

  // We haven't finalized the API contract for unknown
  // locations, so accept either a clear client error
  // or a successful empty result.
  assert.ok(
    response.status === 400 ||
    response.status === 404 ||
    response.status === 200,
    `Unexpected HTTP status: ${response.status}`
  );

  if (response.status === 200) {
    assert.ok(Array.isArray(body.products));
    assert.equal(body.products.length, 0);
  } else {
    assert.ok(body.error || body.message);
  }
});
