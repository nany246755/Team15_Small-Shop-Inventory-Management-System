import { getReplenishmentPlan } from "./services/warehouse.service.js";
import { pool } from "./config/database.js";

// Called by EventBridge, not by an unauthenticated HTTP route.
// Produces a real warehouse replenishment scan and persists a traceable result.
export async function handler(event = {}) {
  if (event.source !== "aws.events" || event["detail-type"] !== "Scheduled Event") {
    throw new Error("This Lambda accepts only EventBridge Scheduled Event payloads");
  }

  const locationCode = "CENTRAL_WAREHOUSE";
  const plan = await getReplenishmentPlan(locationCode);
  const needsAttention = plan.recommendations.map((item) => ({
    productId: item.productId,
    sku: item.sku,
    available: item.available,
    reorderPoint: item.reorderPoint,
    suggestedQty: item.suggestedQty,
    planningStatus: item.planningStatus,
  }));

  const branch = await pool.query(
    `SELECT id FROM branches WHERE code = $1 AND active = TRUE AND location_type = 'WAREHOUSE'`,
    [locationCode],
  );
  if (branch.rowCount !== 1) throw new Error("Central warehouse is not configured");

  const metadata = {
    locationCode,
    calculationStatus: plan.calculationStatus,
    flaggedProducts: needsAttention.length,
    recommendations: needsAttention.slice(0, 25),
    eventId: event.id ?? null,
    scheduledTime: event.time ?? null,
  };

  const saved = await pool.query(
    `INSERT INTO audit_log (actor_id, operation, entity_type, entity_id, branch_id, metadata)
     VALUES (NULL, 'REPLENISHMENT_SCAN_COMPLETED', 'REPLENISHMENT_SCAN', NULL, $1, $2::jsonb)
     RETURNING id, created_at`,
    [branch.rows[0].id, JSON.stringify(metadata)],
  );

  const output = {
    auditId: saved.rows[0].id,
    scannedAt: saved.rows[0].created_at,
    flaggedProducts: needsAttention.length,
    locationCode,
    calculationStatus: plan.calculationStatus,
  };
  console.log(JSON.stringify({ type: "INVENTORY_REORDER_SCAN", ...output }));
  return output;
}
