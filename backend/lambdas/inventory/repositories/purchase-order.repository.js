import { pool, query } from "../config/database.js";

export async function findSuppliers() {
  const result = await query(`
    SELECT
      s.id,
      s.name,
      s.lead_time_days AS "leadTimeDays",
      COUNT(sp.product_id) FILTER (
        WHERE sp.active = TRUE
      )::int AS "productCount"
    FROM suppliers s
    LEFT JOIN supplier_products sp
      ON sp.supplier_id = s.id
    GROUP BY s.id, s.name, s.lead_time_days
    ORDER BY s.name
  `);

  return result.rows;
}

export async function findSupplierProducts(supplierId) {
  const result = await query(
    `
    SELECT p.id, p.sku, p.name, sp.min_order_qty AS "minOrderQty"
    FROM supplier_products sp
    JOIN products p ON p.id = sp.product_id
    WHERE sp.supplier_id = $1
      AND sp.active = TRUE
      AND p.active = TRUE
    ORDER BY p.name, p.sku
    `,
    [supplierId]
  );

  return result.rows;
}

export async function findPurchaseOrders(branchCode) {
  const result = await query(
    `
    SELECT
      po.id,
      po.status,
      po.created_at AS "createdAt",
      po.expected_delivery_date AS "expectedDeliveryDate",
      po.decision_reason AS "decisionReason",

      b.code AS "branchCode",
      b.name AS "branchName",

      s.id AS "supplierId",
      s.name AS "supplierName",

      poi.id AS "itemId",
      poi.product_id AS "productId",
      p.sku,
      p.name AS "productName",

      poi.ordered_qty AS "orderedQty",
      poi.received_qty AS "receivedQty",
      poi.purchase_unit_cost AS "unitCost"

    FROM purchase_orders po
    JOIN branches b
      ON b.id = po.branch_id
    JOIN suppliers s
      ON s.id = po.supplier_id

    LEFT JOIN purchase_order_items poi
      ON poi.purchase_order_id = po.id

    LEFT JOIN products p
      ON p.id = poi.product_id

    WHERE b.code = $1

    ORDER BY po.created_at DESC, po.id, p.name
    `,
    [branchCode]
  );

  return result.rows;
}


export async function insertPurchaseOrder({
  supplierId,
  branchCode,
  createdBy,
  expectedDeliveryDate,
  items,
}) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Confirm requester is an active OWNER.
    const userResult = await client.query(
      `
      SELECT id
      FROM app_users
      WHERE id = $1
        AND role = 'OWNER'
        AND is_active = TRUE
      `,
      [createdBy]
    );

    if (userResult.rowCount !== 1) {
      const error = new Error(
        "Only an active OWNER may create purchase orders"
      );
      error.statusCode = 403;
      throw error;
    }

    // Purchase orders must belong to a warehouse.
    const branchResult = await client.query(
      `
      SELECT id
      FROM branches
      WHERE code = $1
        AND location_type = 'WAREHOUSE'
        AND active = TRUE
      `,
      [branchCode]
    );

    if (branchResult.rowCount !== 1) {
      const error = new Error(
        "Warehouse not found or inactive"
      );
      error.statusCode = 404;
      throw error;
    }

    const supplierResult = await client.query(
      `
      SELECT id
      FROM suppliers
      WHERE id = $1
      `,
      [supplierId]
    );

    if (supplierResult.rowCount !== 1) {
      const error = new Error("Supplier not found");
      error.statusCode = 404;
      throw error;
    }

    // Verify each product belongs to the supplier catalog.
    const catalogResult = await client.query(
      `
      SELECT
        sp.product_id,
        sp.min_order_qty
      FROM supplier_products sp
      JOIN products p
        ON p.id = sp.product_id
      WHERE sp.supplier_id = $1
        AND sp.active = TRUE
        AND p.active = TRUE
        AND sp.product_id = ANY($2::uuid[])
      `,
      [
        supplierId,
        items.map((item) => item.productId),
      ]
    );

    const catalog = new Map(
      catalogResult.rows.map((row) => [
        row.product_id,
        Number(row.min_order_qty),
      ])
    );

    for (const item of items) {
      const minimumQuantity = catalog.get(item.productId);

      if (minimumQuantity === undefined) {
        const error = new Error(
          "Product is not available from this supplier"
        );
        error.statusCode = 400;
        throw error;
      }

      if (item.quantity < minimumQuantity) {
        const error = new Error(
          `Minimum order quantity is ${minimumQuantity}`
        );
        error.statusCode = 400;
        throw error;
      }
    }

    // Create the purchase-order header.
    const orderResult = await client.query(
      `
      INSERT INTO purchase_orders (
        supplier_id,
        branch_id,
        created_by,
        status,
        expected_delivery_date
      )
      VALUES ($1, $2, $3, 'DRAFT', $4)
      RETURNING
        id,
        status,
        created_at,
        expected_delivery_date
      `,
      [
        supplierId,
        branchResult.rows[0].id,
        createdBy,
        expectedDeliveryDate,
      ]
    );

    const order = orderResult.rows[0];

    // Create purchase-order items.
    for (const item of items) {
      await client.query(
        `
        INSERT INTO purchase_order_items (
          purchase_order_id,
          product_id,
          ordered_qty,
          received_qty,
          purchase_unit_cost
        )
        VALUES ($1, $2, $3, 0, $4)
        `,
        [
          order.id,
          item.productId,
          item.quantity,
          item.unitCost,
        ]
      );
    }

    await client.query("COMMIT");

    return order;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
