import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { deriveProductDashboardView } from "../../frontend/src/pages/dashboards/shared/productDashboardView.js";
import { makeProductDashboardApi } from "../../frontend/src/services/productDashboardApi.js";
import { fetchProductManagerInventory } from "../../frontend/src/services/inventoryApi.js";

const neon = {
  source: "neon",
  catalogue: { activeProducts: 7, categories: 1, unpricedProducts: 3 },
  priceTasks: [{ id: "product-1", product: "Detergent", sku: "HOU-005", task: "Initial price pending", state: "Needs first price" }]
};
const ownerApprovals = {
  source: "neon",
  approvalCount: 0,
  approvals: []
};

test("unsigned-in dashboards stay in visibly marked sample preview", () => {
  const view = deriveProductDashboardView({ authenticated: false, loading: false, data: null, error: null });
  assert.equal(view.status, "preview");
  assert.equal(view.catalogue.activeProducts, 128);
  assert.equal(view.catalogue.unpricedProducts, 6);
  assert.equal(view.approvalCount, 3);
});

test("authenticated loading hides all sample product counts and pricing queues", () => {
  const view = deriveProductDashboardView({ authenticated: true, loading: true, data: null, error: null });
  assert.equal(view.status, "loading");
  assert.equal(view.catalogue, null);
  assert.equal(view.approvalCount, null);
  assert.deepEqual(view.priceTasks, []);
  assert.deepEqual(view.approvals, []);
});

test("backend errors never fall back to mock product figures", () => {
  const view = deriveProductDashboardView({ authenticated: true, loading: false, data: null, error: "Access token expired" });
  assert.equal(view.status, "error");
  assert.equal(view.error, "Access token expired");
  assert.equal(view.catalogue, null);
  assert.equal(view.approvalCount, null);
});

test("valid Neon owner response provides exact counts and an empty approvals state", () => {
  const view = deriveProductDashboardView({ authenticated: true, owner: true, loading: false, data: ownerApprovals, error: null });
  assert.equal(view.status, "live");
  assert.equal(view.catalogue, null);
  assert.deepEqual(view.priceTasks, []);
  assert.deepEqual(view.approvals, []);
  assert.equal(view.approvalCount, 0);
});

test("manager response intentionally omits owner-only approvals", () => {
  const view = deriveProductDashboardView({ authenticated: true, loading: false, data: neon, error: null });
  assert.equal(view.status, "live");
  assert.deepEqual(view.catalogue, { activeProducts: 7, categories: 1, unpricedProducts: 3 });
  assert.deepEqual(view.priceTasks, neon.priceTasks);
  assert.deepEqual(view.approvals, []);
  assert.equal(view.approvalCount, null);
});

test("invalid server response fails closed without displaying demo data", () => {
  const invalid = [
    null,
    { ...neon, source: "sample" },
    { ...neon, catalogue: { ...neon.catalogue, activeProducts: "7" } },
    { ...neon, priceTasks: null },
    ownerApprovals
  ];
  for (const data of invalid) {
    const view = deriveProductDashboardView({ authenticated: true, loading: false, data, error: null });
    assert.equal(view.status, "error");
    assert.equal(view.catalogue, null);
  }
  for (const data of [neon, { ...ownerApprovals, approvalCount: -1 }, { ...ownerApprovals, approvals: {} }]) {
    const view = deriveProductDashboardView({ authenticated: true, owner: true, loading: false, data, error: null });
    assert.equal(view.status, "error");
    assert.equal(view.approvalCount, null);
  }
});

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test("dashboard service calls the protected Products endpoint using a fresh Cognito token", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => neon };
  };
  let sequence = 0;
  const api = makeProductDashboardApi(async () => `access-token-${++sequence}`);
  const result = await api.summary();
  await api.ownerApprovals();
  assert.equal(result.catalogue.activeProducts, 7);
  assert.equal(sequence, 2);
  assert.equal(requests.length, 2);
  assert.match(requests[0].url, /\/api\/dashboard\/products\/summary$/);
  assert.match(requests[1].url, /\/api\/dashboard\/products\/owner-approvals$/);
  assert.equal(requests[0].options.headers.Authorization, "Bearer access-token-1");
  assert.equal(requests[1].options.headers.Authorization, "Bearer access-token-2");
});

test("missing Cognito access token prevents the HTTP request", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("Unexpected fetch"); };
  await assert.rejects(() => makeProductDashboardApi(async () => null).summary(), /Sign in with Cognito/);
  assert.equal(calls, 0);
});

test("Inventory dashboard requests authenticated counts and preserves valid zeroes", async () => {
  const summary = { lowStockCount: 0, outOfStockCount: 2, incomingOrders: 0 };
  const signal = new AbortController().signal;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "/api/inventory/dashboard/product-manager");
    assert.equal(options.headers.Authorization, "Bearer manager-token");
    assert.equal(options.signal, signal);
    return { ok: true, json: async () => summary };
  };
  assert.deepEqual(await fetchProductManagerInventory(async () => "manager-token", signal), summary);
});

test("Inventory dashboard rejects unauthorized or incomplete results instead of inventing counts", async () => {
  globalThis.fetch = async () => ({ ok: false, status: 403, json: async () => ({ error: "Access denied" }) });
  await assert.rejects(fetchProductManagerInventory(async () => "token"), /Access denied/);

  globalThis.fetch = async () => ({ ok: true, json: async () => ({ lowStockCount: 1 }) });
  await assert.rejects(fetchProductManagerInventory(async () => "token"), /invalid dashboard summary/);
});
