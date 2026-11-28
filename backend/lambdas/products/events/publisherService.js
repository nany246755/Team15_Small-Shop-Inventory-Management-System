import { randomUUID } from "node:crypto";

// The Products publisher owns ONLY product-pricing events in the shared outbox.
// Sales and Inventory events remain the responsibility of their own services.
export const PRICING_EVENT_TYPES = ["PRODUCT_PRICE_CHANGED", "REPRICING_BATCH_APPLIED"];

const CLAIM = `
WITH ready AS (
  SELECT id FROM public.outbox_events
   WHERE event_type = ANY($1::text[])
     AND published_at IS NULL
     AND next_attempt_at <= NOW()
     AND (lease_expires_at IS NULL OR lease_expires_at < NOW())
   ORDER BY created_at, id
   LIMIT $2
   FOR UPDATE SKIP LOCKED
)
UPDATE public.outbox_events AS event
   SET claimed_by = $3,
       lease_expires_at = NOW() + INTERVAL '2 minutes',
       attempt_count = attempt_count + 1
  FROM ready
 WHERE event.id = ready.id
RETURNING event.id, event.event_type, event.aggregate_id, event.payload,
          event.created_at, event.attempt_count`;

const PUBLISHED = `
UPDATE public.outbox_events
   SET published_at = NOW(), claimed_by = NULL, lease_expires_at = NULL,
       last_error = NULL
 WHERE id = $1 AND claimed_by = $2 AND published_at IS NULL`;

const RETRY = `
UPDATE public.outbox_events
   SET claimed_by = NULL, lease_expires_at = NULL,
       next_attempt_at = NOW() + $3::integer * INTERVAL '1 second',
       last_error = $4
 WHERE id = $1 AND claimed_by = $2 AND published_at IS NULL`;

export function eventBridgeEntry(row, eventBusName) {
  if (!PRICING_EVENT_TYPES.includes(row.event_type)) {
    throw new Error("This event does not belong to the Products publisher.");
  }
  return {
    EventBusName: eventBusName,
    Source: "team15.products",
    DetailType: row.event_type,
    Time: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    Detail: JSON.stringify({
      event_id: row.id,
      aggregate_id: row.aggregate_id,
      event_type: row.event_type,
      payload: row.payload
    })
  };
}

function retryDelay(attempts) {
  return Math.min(300, 5 * 2 ** Math.min(Math.max(attempts - 1, 0), 6));
}

// A single statement claims rows atomically. EventBridge delivery happens AFTER
// commit; delivery failure cannot undo an Owner-approved price application.
// A crash between delivery and acknowledgement can send an event twice: every
// consumer must deduplicate by event_id using processed_events.
export async function publishPendingPricingEvents({ query, putEvents, eventBusName, limit = 10 }) {
  if (typeof query !== "function" || typeof putEvents !== "function") {
    throw new Error("Outbox query and EventBridge delivery functions are required.");
  }
  if (typeof eventBusName !== "string" || !eventBusName.trim()) {
    throw new Error("PRICING_EVENT_BUS_NAME is required.");
  }
  const claimId = randomUUID();
  const batchSize = Math.max(1, Math.min(10, Number.isInteger(limit) ? limit : 10));
  const { rows } = await query(CLAIM, [PRICING_EVENT_TYPES, batchSize, claimId]);
  if (rows.length === 0) return { claimed: 0, published: 0, retry: 0 };

  let entries;
  try {
    entries = await putEvents(rows.map((row) => eventBridgeEntry(row, eventBusName)));
  } catch (error) {
    // Keep the retry reason bounded and never persist a payload or credentials.
    entries = rows.map(() => ({ ErrorCode: error?.name || "EVENTBRIDGE_UNAVAILABLE" }));
  }
  // PutEvents can return HTTP 200 with some entries failed.
  const delivered = Array.isArray(entries?.Entries) ? entries.Entries : entries;
  let published = 0;
  let retry = 0;
  for (const [index, row] of rows.entries()) {
    const result = Array.isArray(delivered) ? delivered[index] : undefined;
    if (result?.EventId && !result.ErrorCode) {
      await query(PUBLISHED, [row.id, claimId]);
      published += 1;
    } else {
      const reason = String(result?.ErrorCode || "EVENTBRIDGE_NO_CONFIRMATION").slice(0, 120);
      await query(RETRY, [row.id, claimId, retryDelay(row.attempt_count), reason]);
      retry += 1;
    }
  }
  return { claimed: rows.length, published, retry };
}
