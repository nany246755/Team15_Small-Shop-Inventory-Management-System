import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = await readFile(
  new URL("../../backend/lambdas/products/repositories/productRepository.js", import.meta.url), "utf8"
);
let unique = 0;
async function repository(fakePool) {
  globalThis.__catalogueAuditTestPool = fakePool;
  const injected = source.replace(
    'import { pool } from "../../../shared/database/database.js";',
    "const pool = globalThis.__catalogueAuditTestPool;"
  );
  assert.notEqual(injected, source);
  return import(`data:text/javascript;base64,${Buffer.from(injected).toString("base64")}#${++unique}`);
}

function fixture(failAudit = false) {
  const events = [];
  const product = { id: "product-id", sku: "DRY-012", name: "Milk", category: "Dairy" };
  const client = {
    query: async (sql, params) => {
      const statement = sql.trim();
      events.push({ statement, params });
      if (statement.startsWith("INSERT INTO public.audit_log") && failAudit) {
        throw new Error("Audit failed");
      }
      if (statement.startsWith("INSERT INTO public.products") || statement.startsWith("UPDATE public.products")) {
        return { rows: [product], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    release: () => events.push({ statement: "RELEASE" })
  };
  return { events, pool: { connect: async () => client } };
}

test("creating a Product writes zero-stock setup and actor-attributed audit in one transaction", async () => {
  const db = fixture();
  const repo = await repository(db.pool);
  await repo.insertProduct({ sku: "DRY-012", name: "Milk", barcode: "321", category: "Dairy", reorder_point: 2 }, "actor-123");
  const statements = db.events.map(({ statement }) => statement);
  assert.equal(statements[0], "BEGIN");
  assert.ok(statements.some((stmt) => stmt.includes("INSERT INTO public.stock_balances")));
  assert.ok(statements.some((stmt) => stmt.includes("INSERT INTO public.branch_stock_balances")));
  const audit = db.events.find(({ statement }) => statement.includes("INSERT INTO public.audit_log"));
  assert.deepEqual(audit.params.slice(0, 3), ["actor-123", "PRODUCT_CREATED", "product-id"]);
  assert.ok(statements.includes("COMMIT"));
});

test("catalogue mutation rolls back if audit persistence fails", async () => {
  const db = fixture(true);
  const repo = await repository(db.pool);
  await assert.rejects(() => repo.updateProductDetails("product-id", { name: "Updated Milk" }, "actor-123"), /Audit failed/);
  assert.ok(db.events.some(({ statement }) => statement === "ROLLBACK"));
  assert.ok(!db.events.some(({ statement }) => statement === "COMMIT"));
});

test("archive and reactivate audit their verified application actor", async () => {
  const db = fixture();
  const repo = await repository(db.pool);
  await repo.setProductActive("product-id", false, "actor-123");
  await repo.setProductActive("product-id", true, "actor-123");
  const audits = db.events.filter(({ statement }) => statement.includes("INSERT INTO public.audit_log"));
  assert.deepEqual(audits.map(({ params }) => params[1]), ["PRODUCT_ARCHIVED", "PRODUCT_REACTIVATED"]);
  assert.ok(audits.every(({ params }) => params[0] === "actor-123"));
});
