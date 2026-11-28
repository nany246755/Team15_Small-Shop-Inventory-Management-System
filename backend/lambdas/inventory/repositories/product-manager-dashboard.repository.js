import { query } from "../config/database.js";

export async function readProductManagerInventory() {
  const { rows } = await query(`
    WITH active_locations AS (
      SELECT id FROM branches
      WHERE active AND location_type IN ('WAREHOUSE', 'SHOP')
    ), available_stock AS (
      SELECT COALESCE(balance.on_hand - balance.reserved, 0) AS available,
             product.reorder_point
      FROM products product
      CROSS JOIN active_locations location
      LEFT JOIN branch_stock_balances balance
        ON balance.branch_id = location.id AND balance.product_id = product.id
      WHERE product.active
    )
    SELECT COUNT(*) FILTER (WHERE available > 0 AND available <= reorder_point)::int AS "lowStockCount",
           COUNT(*) FILTER (WHERE available <= 0)::int AS "outOfStockCount",
           (
             SELECT COUNT(*)::int
             FROM purchase_orders order_header
             JOIN active_locations location ON location.id = order_header.branch_id
             WHERE order_header.status IN ('PLACED', 'PARTIAL')
           ) AS "incomingOrders"
    FROM available_stock
  `);

  return rows[0];
}
