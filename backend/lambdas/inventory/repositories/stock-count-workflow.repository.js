
import { pool, query } from "../config/database.js";

function httpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function withTransaction(operation) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await operation(client);

    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function requireActiveUser(client, userId) {
  const result = await client.query(
    `
    SELECT id, role
    FROM app_users
    WHERE id = $1 AND is_active = TRUE
    `,
    [userId]
  );

  if (result.rowCount !== 1) {
    throw httpError("Active user required", 403);
  }

  return result.rows[0];
}

async function requireActiveOwner(client, userId) {
  const user = await requireActiveUser(client, userId);

  if (user.role !== "OWNER") {
    throw httpError("Active OWNER approval required", 403);
  }
}

async function recordAudit(
  client,
  { actorId, operation, countId, branchId, metadata }
) {
  await client.query(
    `
    INSERT INTO audit_log (
      actor_id,
      operation,
      entity_type,
      entity_id,
      branch_id,
      metadata
    )
    VALUES (
      $1,
      $2,
      'STOCK_COUNT',
      $3,
      $4,
      $5::jsonb
    )
    `,
    [
      actorId,
      operation,
      countId,
      branchId,
      JSON.stringify(metadata),
    ]
  );
}

// =============================================
// Create physical stock count
// =============================================

export async function findCountableProducts(branchCode) {
  const result = await query(
    `
    SELECT p.id, p.sku, p.name, bs.on_hand AS "expectedQty"
    FROM branch_stock_balances bs
    JOIN branches b ON b.id = bs.branch_id
    JOIN products p ON p.id = bs.product_id
    WHERE b.code = $1
      AND b.active = TRUE
      AND b.location_type IN ('WAREHOUSE', 'SHOP')
      AND p.active = TRUE
    ORDER BY p.name, p.sku
    `,
    [branchCode]
  );

  return result.rows;
}

export async function insertStockCount({
  branchCode,
  productId,
  countedQty,
  reason,
  userId,
}) {
  return withTransaction(async (client) => {
    await requireActiveUser(client, userId);

    const branchResult = await client.query(
      `
      SELECT id, code
      FROM branches
      WHERE code = $1
        AND active = TRUE
        AND location_type IN ('WAREHOUSE', 'SHOP')
      `,
      [branchCode]
    );

    if (branchResult.rowCount !== 1) {
      throw httpError("Active branch not found", 404);
    }

    const branch = branchResult.rows[0];

    const productResult = await client.query(
      `
      SELECT id
      FROM products
      WHERE id = $1 AND active = TRUE
      `,
      [productId]
    );

    if (productResult.rowCount !== 1) {
      throw httpError("Active product not found", 404);
    }

    // Lock the branch balance to take a consistent
    // expected-quantity snapshot.
    const balanceResult = await client.query(
      `
      SELECT on_hand, reserved
      FROM branch_stock_balances
      WHERE branch_id = $1
        AND product_id = $2
      FOR UPDATE
      `,
      [branch.id, productId]
    );

    if (balanceResult.rowCount !== 1) {
      throw httpError(
        "No branch stock balance exists for this product",
        409
      );
    }

    const expectedQty = Number(
      balanceResult.rows[0].on_hand
    );

    if (countedQty !== expectedQty && !reason) {
      throw httpError(
        "A reason is required when counted stock differs",
        400
      );
    }

    // Only one open count per product and branch.
    const pending = await client.query(
      `
      SELECT id
      FROM stock_counts
      WHERE branch_id = $1
        AND product_id = $2
        AND status = 'PENDING'
      LIMIT 1
      `,
      [branch.id, productId]
    );

    if (pending.rowCount > 0) {
      throw httpError(
        "A pending count already exists for this product and branch",
        409
      );
    }

    const inserted = await client.query(
      `
      INSERT INTO stock_counts (
        product_id,
        branch_id,
        expected_qty,
        counted_qty,
        status,
        reason,
        requested_by
      )
      VALUES (
        $1, $2, $3, $4, 'PENDING', $5, $6
      )
      RETURNING
        id,
        status,
        expected_qty,
        counted_qty,
        created_at
      `,
      [
        productId,
        branch.id,
        expectedQty,
        countedQty,
        reason || null,
        userId,
      ]
    );

    const count = inserted.rows[0];

    await recordAudit(client, {
      actorId: userId,
      operation: "STOCK_COUNT_SUBMITTED",
      countId: count.id,
      branchId: branch.id,
      metadata: {
        productId,
        branchCode,
        expectedQty,
        countedQty,
        variance: countedQty - expectedQty,
        reason: reason || null,
      },
    });

    return {
      id: count.id,
      status: count.status,
      branchCode,
      productId,
      expectedQty,
      countedQty,
      variance: countedQty - expectedQty,
      createdAt: count.created_at,
    };
  });
}

// =============================================
// Approve or reject physical stock count
// =============================================

export async function reviewStockCount({
  countId,
  action,
  reviewNote,
  userId,
}) {
  return withTransaction(async (client) => {
    await requireActiveOwner(client, userId);

    const countResult = await client.query(
      `
      SELECT
        id,
        product_id,
        branch_id,
        expected_qty,
        counted_qty,
        reason,
        status
      FROM stock_counts
      WHERE id = $1
      FOR UPDATE
      `,
      [countId]
    );

    if (countResult.rowCount !== 1) {
      throw httpError("Stock count not found", 404);
    }

    const count = countResult.rows[0];

    if (count.status !== "PENDING") {
      throw httpError(
        "Only PENDING stock counts can be reviewed",
        409
      );
    }

    const expectedQty = Number(count.expected_qty);
    const countedQty = Number(count.counted_qty);
    const variance = countedQty - expectedQty;

    // A rejected count never changes inventory.
    if (action === "reject") {
      await client.query(
        `
        UPDATE stock_counts
        SET status = 'REJECTED',
            reviewed_by = $2,
            reviewed_at = NOW()
        WHERE id = $1
        `,
        [countId, userId]
      );

      await recordAudit(client, {
        actorId: userId,
        operation: "STOCK_COUNT_REJECTED",
        countId,
        branchId: count.branch_id,
        metadata: {
          expectedQty,
          countedQty,
          variance,
          reviewNote: reviewNote || null,
        },
      });

      return {
        id: countId,
        status: "REJECTED",
        variance,
        adjustedNow: 0,
      };
    }

    // Prevent overwriting stock changed by sales,
    // transfers or other inventory operations.
    const branchResult = await client.query(
      `
      SELECT on_hand, reserved
      FROM branch_stock_balances
      WHERE branch_id = $1
        AND product_id = $2
      FOR UPDATE
      `,
      [count.branch_id, count.product_id]
    );

    if (branchResult.rowCount !== 1) {
      throw httpError(
        "Branch stock balance no longer exists",
        409
      );
    }

    const branchStock = branchResult.rows[0];

    if (Number(branchStock.on_hand) !== expectedQty) {
      throw httpError(
        "Stock changed since the count was submitted. Submit a new count.",
        409
      );
    }

    if (countedQty < Number(branchStock.reserved)) {
      throw httpError(
        "Counted stock cannot be below reserved stock",
        409
      );
    }

    const globalResult = await client.query(
      `
      SELECT on_hand, reserved
      FROM stock_balances
      WHERE product_id = $1
      FOR UPDATE
      `,
      [count.product_id]
    );

    if (globalResult.rowCount !== 1) {
      throw httpError(
        "Global stock balance is missing",
        409
      );
    }

    // Refuse adjustments if the existing inventory
    // is already inconsistent.
    const totalsResult = await client.query(
      `
      SELECT
        COALESCE(SUM(on_hand), 0) AS total_on_hand,
        COALESCE(SUM(reserved), 0) AS total_reserved
      FROM branch_stock_balances
      WHERE product_id = $1
      `,
      [count.product_id]
    );

    const globalStock = globalResult.rows[0];
    const totals = totalsResult.rows[0];

    if (
      Number(globalStock.on_hand) !==
        Number(totals.total_on_hand) ||
      Number(globalStock.reserved) !==
        Number(totals.total_reserved)
    ) {
      throw httpError(
        "Stock balances must be reconciled before approval",
        409
      );
    }

    const newGlobalOnHand =
      Number(globalStock.on_hand) + variance;

    if (
      newGlobalOnHand < 0 ||
      newGlobalOnHand < Number(globalStock.reserved)
    ) {
      throw httpError(
        "Adjustment would violate global stock reservations",
        409
      );
    }

    if (variance !== 0) {
      await client.query(
        `
        UPDATE branch_stock_balances
        SET on_hand = $3,
            version = version + 1
        WHERE branch_id = $1
          AND product_id = $2
        `,
        [
          count.branch_id,
          count.product_id,
          countedQty,
        ]
      );

      await client.query(
        `
        UPDATE stock_balances
        SET on_hand = on_hand + $2,
            version = version + 1
        WHERE product_id = $1
        `,
        [count.product_id, variance]
      );

      await client.query(
        `
        INSERT INTO stock_movements (
          product_id,
          movement_type,
          quantity_delta,
          reason,
          reference_id,
          actor_id,
          branch_id
        )
        VALUES (
          $1,
          'CORRECTION',
          $2,
          $3,
          $4,
          $5,
          $6
        )
        `,
        [
          count.product_id,
          variance,
          count.reason || "Physical stock count",
          countId,
          userId,
          count.branch_id,
        ]
      );
    }

    await client.query(
      `
      UPDATE stock_counts
      SET status = 'APPROVED',
          reviewed_by = $2,
          reviewed_at = NOW()
      WHERE id = $1
      `,
      [countId, userId]
    );

    await recordAudit(client, {
      actorId: userId,
      operation: "STOCK_COUNT_APPROVED",
      countId,
      branchId: count.branch_id,
      metadata: {
        expectedQty,
        countedQty,
        variance,
        reviewNote: reviewNote || null,
      },
    });

    return {
      id: countId,
      status: "APPROVED",
      expectedQty,
      countedQty,
      variance,
      adjustedNow: variance,
    };
  });
}
