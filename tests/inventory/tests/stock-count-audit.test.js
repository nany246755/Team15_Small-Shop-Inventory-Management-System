
import test from "node:test";
import assert from "node:assert/strict";

import {
  validateAuditBranchCode,
} from "../../../backend/lambdas/inventory/services/stock-count-audit.service.js";

const BASE =
  process.env.INVENTORY_TEST_BASE_URL ||
  "http://localhost:4002";

test("Accepts all branches filter", () => {
  assert.equal(
    validateAuditBranchCode(undefined),
    null
  );
});

test("Accepts valid branch code", () => {
  assert.equal(
    validateAuditBranchCode("MAIN"),
    "MAIN"
  );
});

test("Rejects invalid branch code", () => {
  assert.throws(
    () => validateAuditBranchCode("invalid code"),
    /Invalid branch code/
  );
});

test("Stock Count Audit overview returns 200", async () => {
  const response = await fetch(
    `${BASE}/api/inventory/stock-counts/overview`
  );

  assert.equal(response.status, 200);

  const data = await response.json();

  assert.ok(data.summary);
  assert.ok(Array.isArray(data.locations));
  assert.ok(Array.isArray(data.counts));
  assert.ok(Array.isArray(data.auditEvents));
  assert.ok(Array.isArray(data.movements));
  assert.ok(Array.isArray(data.damagedMovements));
});

test("Main Shop filter returns 200", async () => {
  const response = await fetch(
    `${BASE}/api/inventory/stock-counts/overview?branchCode=MAIN`
  );

  assert.equal(response.status, 200);

  const data = await response.json();

  assert.equal(data.selectedBranchCode, "MAIN");

  for (const count of data.counts) {
    assert.equal(count.branchCode, "MAIN");
  }
});

test("Invalid branch filter returns 400", async () => {
  const response = await fetch(
    `${BASE}/api/inventory/stock-counts/overview?branchCode=invalid%20code`
  );

  assert.equal(response.status, 400);
});
