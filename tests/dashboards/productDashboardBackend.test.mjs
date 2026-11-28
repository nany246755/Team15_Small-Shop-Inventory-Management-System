import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { readOwnerDashboardApprovals, readProductDashboard } from "../../backend/lambdas/products/repositories/productDashboardRepository.js";
import { makeProductDashboardApi } from "../../frontend/src/services/productDashboardApi.js";

const managerId = "11111111-1111-4111-8111-111111111111";

function fakeQuery(fixtures, calls) {
  return async (sql, params) => {
    assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|ALTER|DROP)\b/i, "Dashboard must be read-only");
    const name = /\/\* dashboard:products:([\w-]+) \*\//.exec(sql)?.[1];
    assert.ok(name, "Each product-dashboard SQL query must be named");
    calls.push({ name, params, sql });
    return { rows: fixtures[name] ?? [] };
  };
}

const fixtures = {
  catalogue: [{ active_products: 6, categories: 3, unpriced_products: 2 }],
  workqueue: [{ id: "batch-1", reason: "Beverages repricing", status: "DRAFT", items: 3 }],
  unpriced: [{ id: "prod-1", name: "Detergent", sku: "HOU-005" }],
  approvals: [{ id: "batch-2", reason: "First price", item_count: 1, requester: "Nany", created_at: "2026-11-24T12:00:00Z" }],
  "approval-count": [{ count: 4 }]
};

test("Product Manager reads company-wide product counts, own proposals, and unpriced products", async () => {
  const calls = [];
  const data = await readProductDashboard(fakeQuery(fixtures, calls), managerId);
  assert.equal(data.source, "neon");
  assert.deepEqual(data.catalogue, { activeProducts: 6, categories: 3, unpricedProducts: 2 });
  assert.equal(data.priceTasks.length, 2);
  assert.equal(data.priceTasks[0].state, "Draft prepared");
  assert.equal(data.priceTasks[1].state, "Needs first price");
  assert.deepEqual(calls.find((c) => c.name === "workqueue").params, [managerId]);
  assert.equal(data.approvals, undefined, "Owner-only approvals must not be returned to Manager");
  assert.equal(calls.some((c) => c.name === "approvals" || c.name === "approval-count"), false);
});

test("Owner sees company-wide pending approvals without changing pricing data", async () => {
  const calls = [];
  const data = await readOwnerDashboardApprovals(fakeQuery(fixtures, calls));
  assert.equal(data.approvalCount, 4);
  assert.equal(data.approvals.length, 1);
  assert.equal(data.approvals[0].kind, "Individual pricing");
  assert.match(data.approvals[0].subtitle, /requested by Nany/);
  assert.equal(data.catalogue, undefined);
  assert.equal(data.priceTasks, undefined);
  assert.deepEqual(calls.map((call) => call.name), ["approvals", "approval-count"]);
  assert.deepEqual(calls.find((c) => c.name === "approval-count").params, []);
});

test("empty Neon tables produce zero statistics and empty queues", async () => {
  const query = fakeQuery({}, []);
  const data = await readProductDashboard(query, managerId);
  const owner = await readOwnerDashboardApprovals(query);
  assert.deepEqual(data.catalogue, { activeProducts: 0, categories: 0, unpricedProducts: 0 });
  assert.deepEqual(data.priceTasks, []);
  assert.deepEqual(owner.approvals, []);
  assert.equal(owner.approvalCount, 0);
});

test("pricing proposals stay scoped to the manager; no untrusted role enters the SQL", async () => {
  const calls = [];
  await readProductDashboard(fakeQuery(fixtures, calls), managerId);
  const work = calls.find((c) => c.name === "workqueue");
  assert.match(work.sql, /AND b\.requested_by = \$1::uuid/);
  assert.match(work.sql, /b\.status IN \('DRAFT', 'SUBMITTED'\)/);
  assert.match(calls.find((c) => c.name === "catalogue").sql, /FROM products WHERE active = TRUE/);
});

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test("frontend service requests the correct Products endpoint with a fresh Cognito token", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({ source: "neon", catalogue: { activeProducts: 6 } }) };
  };
  let tokenCounter = 0;
  const api = makeProductDashboardApi(async () => `access-${++tokenCounter}`);
  const first = await api.summary();
  await api.summary();
  assert.equal(first.catalogue.activeProducts, 6);
  assert.equal(requests.length, 2);
  assert.equal(tokenCounter, 2);
  assert.match(requests[0].url, /\/api\/dashboard\/products\/summary$/);
  assert.equal(requests[0].options.headers.Authorization, "Bearer access-1");
  assert.equal(requests[1].options.headers.Authorization, "Bearer access-2");
  assert.equal(requests[0].options.headers.role, undefined);
});

test("missing Cognito token fails closed before any Products request", async () => {
  let requests = 0;
  globalThis.fetch = async () => { requests++; throw new Error("should never fetch"); };
  await assert.rejects(() => makeProductDashboardApi(async () => null).summary(), /Cognito/);
  assert.equal(requests, 0);
});
