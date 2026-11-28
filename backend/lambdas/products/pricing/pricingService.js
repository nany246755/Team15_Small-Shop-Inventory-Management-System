import { randomUUID } from "node:crypto";
import {
  costUnits, grossMarginPercent, isStaleSnapshot, minimumPriceCents,
  money, percentBps, priceCents
} from "./pricingMath.js";
import { evaluatePricingEntry } from "./pricingPolicy.js";
import {
  auditPricing, findBatch, findBatchItems, findPricingProducts,
  findPricingRules, inPricingTransaction, insertBatch, insertBatchItem,
  listActivePricingRules, listBatchesForActor, listPriceHistory,
  outboxPricing, pool
} from "./pricingRepository.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PricingFailure extends Error {
  constructor(status, code, message, errors) {
    super(message);
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

const fail = (status, code, message, errors) => {
  throw new PricingFailure(status, code, message, errors);
};

function validUuid(id) {
  if (typeof id !== "string" || !UUID.test(id)) {
    fail(400, "INVALID_ID", "A valid UUID is required.");
  }
  return id;
}

function validBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    fail(400, "INVALID_BODY", "A JSON object is required.");
  }
}

function validReason(value) {
  if (typeof value !== "string" || value.trim().length < 5 ||
      value.trim().length > 500) {
    fail(400, "INVALID_REASON", "Provide a reason of 5 to 500 characters.");
  }
  return value.trim();
}

function validPrice(value) {
  const cents = priceCents(value);
  if (cents === null || cents <= 0) {
    fail(400, "INVALID_PRICE", "Proposed price must be positive, with at most 2 decimal places.");
  }
  return cents;
}

function normalizedRequest(body) {
  validBody(body);
  const hasItems = Object.hasOwn(body, "items");
  const hasProductIds = Object.hasOwn(body, "product_ids");
  if (hasItems === hasProductIds) {
    fail(400, "INVALID_SELECTION", "Provide either items or product_ids, not both.");
  }

  let entries;
  if (hasItems) {
    if (!Array.isArray(body.items)) fail(400, "INVALID_SELECTION", "items must be an array.");
    entries = body.items.map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        fail(400, "INVALID_SELECTION", "Every item must contain a product_id and proposed_price.");
      }
      validUuid(item.product_id);
      return { product_id: item.product_id, proposedCents: validPrice(item.proposed_price) };
    });
  } else {
    if (!Array.isArray(body.product_ids) || !body.adjustment ||
        typeof body.adjustment !== "object" || Array.isArray(body.adjustment)) {
      fail(400, "INVALID_SELECTION", "product_ids and adjustment are required.");
    }
    entries = body.product_ids.map((id) => ({ product_id: validUuid(id) }));
    // Validate the adjustment even if every selected product turns out unpriced.
    if (!["FIXED", "PERCENT"].includes(body.adjustment.mode) ||
        !["INCREASE", "DECREASE"].includes(body.adjustment.direction)) {
      fail(400, "INVALID_ADJUSTMENT", "Invalid adjustment mode or direction.");
    }
    const amount = body.adjustment.mode === "FIXED"
      ? priceCents(body.adjustment.amount)
      : percentBps(body.adjustment.amount);
    if (amount === null || amount <= 0 ||
        (body.adjustment.mode === "PERCENT" &&
          (amount > 100000 || (body.adjustment.direction === "DECREASE" && amount >= 10000)))) {
      fail(400, "INVALID_ADJUSTMENT", "Invalid positive adjustment amount.");
    }
  }
  if (entries.length < 1 || entries.length > 100 ||
      new Set(entries.map((item) => item.product_id.toLowerCase())).size !== entries.length) {
    fail(400, "INVALID_SELECTION", "Select 1–100 different products.");
  }
  return { entries, adjustment: hasItems ? null : body.adjustment };
}

async function evaluateRequest(db, normalized, lock = false) {
  const ids = normalized.entries.map((entry) => entry.product_id);
  const products = await findPricingProducts(db, ids, lock);
  const byId = new Map(products.map((product) => [product.id.toLowerCase(), product]));
  const categories = [...new Set(products.map((product) => product.category))];
  const rules = await findPricingRules(db, categories, lock);
  const byCategory = new Map(rules.map((rule) => [rule.category, rule]));
  const items = normalized.entries.map((entry) => {
    const product = byId.get(entry.product_id.toLowerCase());
    return evaluatePricingEntry(
      entry, product, product ? byCategory.get(product.category) : null,
      normalized.adjustment
    );
  });
  return { can_submit: items.every((item) => item.valid), count: items.length, items };
}

export async function getPricingDetails(id) {
  validUuid(id);
  const products = await findPricingProducts(pool, [id]);
  const product = products[0];
  if (!product) fail(404, "NOT_FOUND", "Product not found.");
  const rules = await findPricingRules(pool, [product.category]);
  const rule = rules[0] ?? null;
  const cost = costUnits(product.moving_average_cost);
  const minimum = rule && cost && minimumPriceCents(cost, percentBps(rule.minimum_margin_percent));
  const target = rule && cost && minimumPriceCents(cost, percentBps(rule.target_margin_percent));
  return {
    product,
    available_stock: product.on_hand - product.reserved,
    pricing_rule: rule,
    minimum_price: minimum === null || !minimum ? null : money(minimum),
    target_price: target === null || !target ? null : money(target),
    gross_margin_percent: grossMarginPercent(priceCents(product.selling_price), cost),
    can_request_price: Boolean(product.active && product.has_receipt && cost > 0 && rule)
  };
}

export async function getProductPriceHistory(id, limit = 50) {
  validUuid(id);
  const products = await findPricingProducts(pool, [id]);
  if (!products.length) fail(404, "NOT_FOUND", "Product not found.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    fail(400, "INVALID_LIMIT", "limit must be an integer from 1 to 100.");
  }
  return listPriceHistory(id, limit);
}

export async function getPricingRules() {
  return listActivePricingRules();
}

export async function setCategoryPricingRule(category, body, actor) {
  validBody(body);
  if (actor.role !== "OWNER") fail(403, "FORBIDDEN", "Owner access required.");
  if (typeof category !== "string" || category.length > 120 || !category.trim()) {
    fail(400, "INVALID_CATEGORY", "A valid category is required.");
  }
  const min = percentBps(body.minimum_margin_percent);
  const target = percentBps(body.target_margin_percent);
  if (min === null || target === null || min >= 10000 || target >= 10000 || target < min) {
    fail(400, "INVALID_RULE", "Margins must be between 0 and 99.99; target must be at least minimum.");
  }
  return inPricingTransaction(async (db) => {
    // Locks the category row and serializes rule updates for this category.
    const cat = await db.query(
      "SELECT name FROM public.product_categories WHERE name = $1 AND active = TRUE FOR UPDATE",
      [category]
    );
    if (!cat.rowCount) fail(404, "CATEGORY_NOT_FOUND", "Category not found or inactive.");
    await db.query(
      "UPDATE public.pricing_rules SET active = FALSE WHERE scope = 'CATEGORY' AND category = $1 AND active = TRUE",
      [category]
    );
    const saved = await db.query(
      `INSERT INTO public.pricing_rules
         (scope, category, minimum_margin_percent, target_margin_percent, updated_by)
       VALUES ('CATEGORY', $1, $2, $3, $4)
       RETURNING id, scope, category, minimum_margin_percent,
                 target_margin_percent, active, updated_at`,
      [category, (min / 100).toFixed(2), (target / 100).toFixed(2), actor.id]
    );
    await auditPricing(db, actor.id, "PRICING_RULE_SET", "PRICING_RULE", saved.rows[0].id,
      { category, minimum_margin_percent: (min / 100).toFixed(2), target_margin_percent: (target / 100).toFixed(2) });
    return saved.rows[0];
  });
}

export async function previewRepricing(body) {
  const normalized = normalizedRequest(body);
  return evaluateRequest(pool, normalized);
}

export async function createRepricingBatch(body, actor) {
  validBody(body);
  const reason = validReason(body.reason);
  const normalized = normalizedRequest(body);
  const requestId = body.request_id === undefined ? randomUUID() : body.request_id;
  if (typeof requestId !== "string" || !/^[a-zA-Z0-9_-]{8,120}$/.test(requestId)) {
    fail(400, "INVALID_REQUEST_ID", "request_id must contain 8–120 letters, digits, underscores or dashes.");
  }
  return inPricingTransaction(async (db) => {
    const checked = await evaluateRequest(db, normalized, true);
    if (!checked.can_submit) {
      fail(409, "PRICE_VALIDATION_FAILED", "Some products cannot be priced.", checked.items
        .filter((item) => !item.valid).map(({ product_id, reason }) => ({ product_id, reason })));
    }
    const id = await insertBatch(db, { requestId, reason, actorId: actor.id });
    for (const entry of checked.items) {
      await insertBatchItem(db, id, entry);
    }
    await auditPricing(db, actor.id, "REPRICING_BATCH_CREATED", "REPRICING_BATCH", id,
      { item_count: checked.count });
    await outboxPricing(db, "REPRICING_BATCH_CREATED", id, { batch_id: id, requested_by: actor.id });
    return getBatchWithItems(db, id);
  });
}

export async function createIndividualPricingRequest(id, body, actor) {
  validUuid(id);
  validBody(body);
  return createRepricingBatch({
    items: [{ product_id: id, proposed_price: body.proposed_price }],
    reason: body.reason,
    ...(body.request_id !== undefined ? { request_id: body.request_id } : {})
  }, actor);
}

async function getBatchWithItems(db, id) {
  const batch = await findBatch(db, id);
  if (!batch) fail(404, "NOT_FOUND", "Repricing batch not found.");
  return { ...batch, items: await findBatchItems(db, id) };
}

function ensureBatchVisible(batch, actor) {
  if (actor.role !== "OWNER" && String(batch.requested_by) !== String(actor.id)) {
    fail(404, "NOT_FOUND", "Repricing batch not found.");
  }
}

export async function getRepricingBatch(id, actor) {
  validUuid(id);
  const batch = await getBatchWithItems(pool, id);
  ensureBatchVisible(batch, actor);
  return batch;
}

export async function listRepricingBatches(actor, limit = 50) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    fail(400, "INVALID_LIMIT", "limit must be an integer from 1 to 100.");
  }
  return listBatchesForActor(actor.id, actor.role === "OWNER", limit);
}

export async function submitRepricingBatch(id, actor) {
  validUuid(id);
  return inPricingTransaction(async (db) => {
    const batch = await findBatch(db, id, true);
    if (!batch) fail(404, "NOT_FOUND", "Repricing batch not found.");
    ensureBatchVisible(batch, actor);
    if (batch.status !== "DRAFT") fail(409, "INVALID_STATUS", "Only DRAFT batches can be submitted.");
    await db.query("UPDATE public.repricing_batches SET status = 'SUBMITTED' WHERE id = $1", [id]);
    await auditPricing(db, actor.id, "REPRICING_BATCH_SUBMITTED", "REPRICING_BATCH", id);
    await outboxPricing(db, "REPRICING_BATCH_SUBMITTED", id, { batch_id: id });
    return getBatchWithItems(db, id);
  });
}

// Revalidate the exact cost/stock/price snapshots when approving and applying.
// No partial price updates are allowed: a failure rolls back every item.
async function validateStoredBatch(db, id) {
  const items = await findBatchItems(db, id);
  if (!items.length) fail(409, "EMPTY_BATCH", "Batch contains no items.");
  const products = await findPricingProducts(db, items.map((item) => item.product_id), true);
  const productsById = new Map(products.map((product) => [product.id, product]));
  const rules = await findPricingRules(db, [...new Set(products.map((p) => p.category))], true);
  const rulesByCategory = new Map(rules.map((rule) => [rule.category, rule]));
  for (const item of items) {
    const product = productsById.get(item.product_id);
    const rule = product && rulesByCategory.get(product.category);
    if (!product || isStaleSnapshot(item, product)) {
      fail(409, "STALE_BATCH", "Product price or stock cost changed. Create a fresh batch.",
        [{ product_id: item.product_id }]);
    }
    const reevaluated = evaluatePricingEntry(
      { product_id: item.product_id, proposedCents: priceCents(item.proposed_price) },
      product, rule
    );
    if (!reevaluated.valid) {
      fail(409, "PRICE_VALIDATION_FAILED", reevaluated.reason,
        [{ product_id: item.product_id, reason: reevaluated.reason }]);
    }
  }
  return items;
}

export async function reviewRepricingBatch(id, actor, decision, reviewReason) {
  validUuid(id);
  if (actor.role !== "OWNER") fail(403, "FORBIDDEN", "Only Owners can review pricing proposals.");
  if (!["APPROVED", "REJECTED"].includes(decision)) fail(400, "INVALID_DECISION", "Invalid decision.");
  if (decision === "REJECTED") validReason(reviewReason);
  return inPricingTransaction(async (db) => {
    const batch = await findBatch(db, id, true);
    if (!batch) fail(404, "NOT_FOUND", "Repricing batch not found.");
    if (batch.status !== "SUBMITTED") fail(409, "INVALID_STATUS", "Only SUBMITTED batches can be reviewed.");
    if (decision === "APPROVED") await validateStoredBatch(db, id);
    await db.query(
      `UPDATE public.repricing_batches
          SET status = $2, reviewed_by = $3, reviewed_at = NOW(),
              approved_by = CASE WHEN $2 = 'APPROVED' THEN $3::uuid ELSE NULL END,
              approved_at = CASE WHEN $2 = 'APPROVED' THEN NOW() ELSE NULL END,
              review_reason = $4
        WHERE id = $1`,
      [id, decision, actor.id, decision === "REJECTED" ? reviewReason.trim() : null]
    );
    await auditPricing(db, actor.id, `REPRICING_BATCH_${decision}`, "REPRICING_BATCH", id,
      { review_reason: decision === "REJECTED" ? reviewReason.trim() : null });
    await outboxPricing(db, `REPRICING_BATCH_${decision}`, id, { batch_id: id });
    return getBatchWithItems(db, id);
  });
}

export async function applyRepricingBatch(id, actor) {
  validUuid(id);
  if (actor.role !== "OWNER") fail(403, "FORBIDDEN", "Only Owners can apply approved prices.");
  return inPricingTransaction(async (db) => {
    const batch = await findBatch(db, id, true);
    if (!batch) fail(404, "NOT_FOUND", "Repricing batch not found.");
    if (batch.status !== "APPROVED" || !batch.approved_by) {
      fail(409, "INVALID_STATUS", "Only approved batches can be applied.");
    }
    const items = await validateStoredBatch(db, id);
    for (const item of items) {
      const updated = await db.query(
        `UPDATE public.products
            SET selling_price = $2, price_version = price_version + 1
          WHERE id = $1 AND price_version = $3 AND selling_price = $4
          RETURNING id`,
        [item.product_id, item.proposed_price, item.price_version_snapshot, item.old_price]
      );
      if (updated.rowCount !== 1) fail(409, "STALE_BATCH", "Price changed during application.");
      await db.query(
        `INSERT INTO public.price_history
           (product_id, old_price, new_price, actor_id, reason, repricing_batch_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [item.product_id, item.old_price, item.proposed_price, actor.id, batch.reason, id]
      );
      await auditPricing(db, actor.id, "PRODUCT_PRICE_CHANGED", "PRODUCT", item.product_id,
        { old_price: item.old_price, new_price: item.proposed_price, batch_id: id });
      await outboxPricing(db, "PRODUCT_PRICE_CHANGED", item.product_id,
        { product_id: item.product_id, old_price: item.old_price, new_price: item.proposed_price, batch_id: id });
    }
    await db.query(
      "UPDATE public.repricing_batches SET status = 'APPLIED', applied_at = NOW() WHERE id = $1",
      [id]
    );
    await auditPricing(db, actor.id, "REPRICING_BATCH_APPLIED", "REPRICING_BATCH", id,
      { item_count: items.length });
    await outboxPricing(db, "REPRICING_BATCH_APPLIED", id,
      { batch_id: id, item_count: items.length, applied_by: actor.id });
    return getBatchWithItems(db, id);
  });
}
