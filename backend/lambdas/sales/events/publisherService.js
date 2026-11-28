import { randomUUID } from 'node:crypto';

// Sends Sales events from the shared outbox to EventBridge. It takes ONLY Sales event types:
// Products (Nany) and Inventory (Zeinab) publish their own events.
export const SALES_EVENT_TYPES = ['SaleCompleted', 'ReturnRequested', 'ReturnProcessed', 'ReturnRejected'];

// One statement takes up to 10 waiting events and marks them "being sent" for 2 minutes,
// so two publishers running at once never take the same event.
const CLAIM = `
WITH ready AS (
  SELECT id FROM outbox_events
   WHERE event_type = ANY($1::text[])
     AND published_at IS NULL
     AND next_attempt_at <= NOW()
     AND (lease_expires_at IS NULL OR lease_expires_at < NOW())
   ORDER BY created_at, id
   LIMIT $2
   FOR UPDATE SKIP LOCKED
)
UPDATE outbox_events AS event
   SET claimed_by = $3, lease_expires_at = NOW() + INTERVAL '2 minutes', attempt_count = attempt_count + 1
  FROM ready
 WHERE event.id = ready.id
RETURNING event.id, event.event_type, event.aggregate_id, event.branch_id, event.payload, event.created_at, event.attempt_count`;

const SENT = `
UPDATE outbox_events
   SET published_at = NOW(), claimed_by = NULL, lease_expires_at = NULL, last_error = NULL
 WHERE id = $1 AND claimed_by = $2 AND published_at IS NULL`;

const TRY_LATER = `
UPDATE outbox_events
   SET claimed_by = NULL, lease_expires_at = NULL,
       next_attempt_at = NOW() + $3::integer * INTERVAL '1 second', last_error = $4
 WHERE id = $1 AND claimed_by = $2 AND published_at IS NULL`;

// What other services receive. They must ignore an eventId they have already handled
// (processed_events), because a crash right after sending can send an event twice.
export function toEventBridge(row, eventBusName) {
  if (!SALES_EVENT_TYPES.includes(row.event_type)) throw new Error(`${row.event_type} is not a Sales event.`);
  return {
    EventBusName: eventBusName,
    Source: 'team15.sales',
    DetailType: row.event_type,
    Time: new Date(row.created_at),
    Detail: JSON.stringify({
      eventId: row.id,
      eventType: row.event_type,
      aggregateId: row.aggregate_id,
      shopId: row.branch_id ?? null,
      payload: row.payload,
    }),
  };
}

// 5s, 10s, 20s ... up to 5 minutes between tries.
export const waitBeforeRetry = (attempts) => Math.min(300, 5 * 2 ** Math.min(Math.max(attempts - 1, 0), 6));

export async function publishSalesEvents({ query, putEvents, eventBusName, limit = 10 }) {
  if (!eventBusName) throw new Error('SALES_EVENT_BUS_NAME is missing.');
  const claimId = randomUUID();
  const { rows } = await query(CLAIM, [SALES_EVENT_TYPES, Math.min(Math.max(limit, 1), 10), claimId]);
  if (rows.length === 0) return { claimed: 0, published: 0, retry: 0 };

  let results;
  try {
    results = (await putEvents(rows.map((row) => toEventBridge(row, eventBusName)))).Entries;
  } catch (error) {
    results = rows.map(() => ({ ErrorCode: error?.name || 'EVENTBRIDGE_UNAVAILABLE' }));
  }

  // EventBridge can accept some events and refuse others in the same call.
  let published = 0;
  for (const [index, row] of rows.entries()) {
    const result = results?.[index];
    if (result?.EventId && !result.ErrorCode) {
      await query(SENT, [row.id, claimId]);
      published += 1;
    } else {
      const reason = String(result?.ErrorCode || 'EVENTBRIDGE_NO_CONFIRMATION').slice(0, 120);
      await query(TRY_LATER, [row.id, claimId, waitBeforeRetry(row.attempt_count), reason]);
    }
  }
  return { claimed: rows.length, published, retry: rows.length - published };
}
