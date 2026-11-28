import assert from "node:assert/strict";
import { test } from "node:test";
import { makeProductApi } from "../../frontend/src/services/productApi.js";

const respond = (body) => ({ ok: true, json: async () => body });

test("every Products catalogue read and write uses a fresh Cognito token", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let serial = 0;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith("/categories")) return respond({ categories: ["Dairy"] });
    if (url === "/api/products") return respond({ products: [] });
    return respond({ product: { id: "abc" } });
  };
  const api = makeProductApi(async () => `access-${++serial}`);
  await api.getAll();
  await api.getCategories();
  await api.create({ name: "Milk" });
  await api.update("abc", { name: "Updated" });
  await api.archive("abc");
  await api.reactivate("abc");
  await api.delete("abc");

  assert.equal(serial, 7);
  assert.deepEqual(calls.map((call) => call.options.headers.Authorization),
    Array.from({ length: 7 }, (_, index) => `Bearer access-${index + 1}`));
  assert.deepEqual(calls.map((call) => call.options.method),
    ["GET", "GET", "POST", "PATCH", "PATCH", "PATCH", "DELETE"]);
  assert.deepEqual(calls.map((call) => call.url), [
    "/api/products", "/api/products/categories", "/api/products",
    "/api/products/abc", "/api/products/abc/archive",
    "/api/products/abc/reactivate", "/api/products/abc"
  ]);
});

test("missing Cognito token prevents all product calls before HTTP", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = () => { throw new Error("HTTP must never be called"); };
  const api = makeProductApi(async () => null);
  await assert.rejects(() => api.getAll(), /Sign in with Cognito/);
  await assert.rejects(() => api.create({}), /Sign in with Cognito/);
  await assert.rejects(() => api.delete("abc"), /Sign in with Cognito/);
});

test("invalid Products API responses and protected HTTP errors fail closed", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => respond({ count: 0 });
  await assert.rejects(() => makeProductApi(async () => "token").getAll(), /unexpected response/);
  globalThis.fetch = async () => ({
    ok: false, status: 403,
    json: async () => ({ code: "FORBIDDEN", message: "Your role cannot perform this product action." })
  });
  await assert.rejects(() => makeProductApi(async () => "secret-token").create({}), (error) => {
    assert.equal(error.status, 403);
    assert.equal(error.code, "FORBIDDEN");
    assert.doesNotMatch(error.message, /secret-token/);
    return true;
  });
});
