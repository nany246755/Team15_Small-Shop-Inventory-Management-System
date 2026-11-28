import assert from "node:assert/strict";
import { test } from "node:test";

// Only the missing-token path is exercised here: no Neon calls, secrets, or
// running Floci resources are necessary for this rejection test.
process.env.DATABASE_URL ||= "postgresql://unused:unused@127.0.0.1:65433/unused";
const [{ default: app }, { requireProductPermission }] = await Promise.all([
  import("../../backend/lambdas/products/app.js"),
  import("../../backend/shared/auth/requirePricingActor.js")
]);

test("Products Lambda rejects unauthenticated reads, writes and destructive actions", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const health = await fetch(`${origin}/health`);
  assert.equal(health.status, 200);
  const requests = [
    ["GET", "/api/products"],
    ["GET", "/api/products/categories"],
    ["GET", "/api/products/00000000-0000-0000-0000-000000000000"],
    ["POST", "/api/products"],
    ["PATCH", "/api/products/00000000-0000-0000-0000-000000000000"],
    ["DELETE", "/api/products/00000000-0000-0000-0000-000000000000"],
    ["GET", "/api/dashboard/products/summary"]
  ];
  for (const [method, path] of requests) {
    const response = await fetch(`${origin}${path}`, {
      method,
      ...(method === "POST" || method === "PATCH" ? { headers: { "Content-Type": "application/json" }, body: "{}" } : {})
    });
    assert.equal(response.status, 401, `${method} ${path} must require Cognito`);
    assert.equal((await response.json()).code, "AUTH_REQUIRED");
  }
});

test("Neon-sourced permissions allow Product Managers to write, Cashiers to read, and deny other actions", () => {
  function allowed(role, permissions, action) {
    const res = { locals: { pricingActor: { role, permissions } }, statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.payload = payload; return this; } };
    let nextCalled = false;
    requireProductPermission(action)({}, res, () => { nextCalled = true; });
    return { nextCalled, statusCode: res.statusCode, payload: res.payload };
  }
  assert.equal(allowed("PRODUCT_MANAGER", ["PRODUCT_READ", "PRODUCT_WRITE"], "PRODUCT_WRITE").nextCalled, true);
  assert.equal(allowed("OWNER", ["*"], "PRODUCT_WRITE").nextCalled, true);
  assert.equal(allowed("CASHIER", ["PRODUCT_READ"], "PRODUCT_READ").nextCalled, true);
  assert.equal(allowed("CASHIER", ["PRODUCT_READ"], "PRODUCT_WRITE").statusCode, 403);
  assert.equal(allowed("PRODUCT_MANAGER", [], "PRODUCT_WRITE").statusCode, 403);
});
