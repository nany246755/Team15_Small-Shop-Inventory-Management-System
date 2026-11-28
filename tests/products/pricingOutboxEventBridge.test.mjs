import assert from "node:assert/strict";
import { test } from "node:test";
import { eventBridgeEntry, PRICING_EVENT_TYPES, publishPendingPricingEvents } from "../../backend/lambdas/products/events/publisherService.js";

const sampleRow = (id, type = "PRODUCT_PRICE_CHANGED", attempt_count = 1) => ({
  id, event_type: type, aggregate_id: `aggregate-${id}`,
  payload: { product_id: `product-${id}`, new_price: "12.00" },
  created_at: new Date("2026-11-28T08:00:00Z"), attempt_count
});

test("pricing event contains a stable event ID for EventBridge consumer deduplication", () => {
  const entry = eventBridgeEntry(sampleRow("row-1"), "team15-pricing");
  assert.equal(entry.Source, "team15.products");
  assert.equal(entry.DetailType, "PRODUCT_PRICE_CHANGED");
  assert.equal(entry.EventBusName, "team15-pricing");
  assert.equal(JSON.parse(entry.Detail).event_id, "row-1");
  assert.throws(() => eventBridgeEntry(sampleRow("row-1", "SALE_COMPLETED"), "bus"), /does not belong/);
  assert.deepEqual(PRICING_EVENT_TYPES, ["PRODUCT_PRICE_CHANGED", "REPRICING_BATCH_APPLIED"]);
});

test("publisher claims only pricing events and acknowledges partial success individually", async () => {
  const calls = [];
  const rows = [sampleRow("a"), sampleRow("b", "REPRICING_BATCH_APPLIED", 2)];
  const output = await publishPendingPricingEvents({
    eventBusName: "bus",
    query: async (sql, params) => {
      calls.push({ sql, params });
      return sql.includes("WITH ready") ? { rows } : { rows: [], rowCount: 1 };
    },
    putEvents: async (entries) => {
      assert.equal(entries.length, 2);
      assert.equal(JSON.parse(entries[0].Detail).event_id, "a");
      return { Entries: [{ EventId: "event-a" }, { ErrorCode: "InternalFailure" }] };
    }
  });
  assert.deepEqual(output, { claimed: 2, published: 1, retry: 1 });
  assert.deepEqual(calls[0].params[0], PRICING_EVENT_TYPES);
  assert.equal(calls[0].params[1], 10);
  assert.match(calls[0].sql, /FOR UPDATE SKIP LOCKED/);
  assert.match(calls[1].sql, /published_at = NOW\(\)/);
  assert.match(calls[2].sql, /next_attempt_at/);
  assert.equal(calls[2].params[2], 10); // exponential backoff for second attempt
  assert.equal(calls[2].params[3], "InternalFailure");
});

test("delivery outage returns rows to bounded retry queue without losing committed events", async () => {
  const calls = [];
  const result = await publishPendingPricingEvents({
    query: async (sql, params) => {
      calls.push({ sql, params });
      return sql.includes("WITH ready") ? { rows: [sampleRow("c", "PRODUCT_PRICE_CHANGED", 15)] } : { rowCount: 1 };
    },
    eventBusName: "bus",
    putEvents: async () => { throw Object.assign(new Error("network"), { name: "NetworkingError" }); }
  });
  assert.deepEqual(result, { claimed: 1, published: 0, retry: 1 });
  assert.equal(calls[1].params[2], 300);
  assert.equal(calls[1].params[3], "NetworkingError");
});

test("publisher fails closed with no event bus and does not claim database rows", async () => {
  await assert.rejects(() => publishPendingPricingEvents({
    query: () => { throw new Error("must not query"); },
    putEvents: async () => {}, eventBusName: ""
  }), /PRICING_EVENT_BUS_NAME/);
});
