// SQL only, for the Owner. Amounts come from saved prices and costs, never from today's.

// A sale counts when it was completed. A return counts when it was processed, so it never changes an earlier month.
// $1 from (included), $2 to (not included), $3 shop or null.
const LINES = `
  SELECT s.branch_id, i.product_id, s.completed_at AS at, TRUE AS sold, FALSE AS damaged, i.quantity,
         i.quantity * i.unit_sale_price AS amount, i.quantity * i.unit_cost_at_sale AS cost
    FROM sales s JOIN sale_items i ON i.sale_id = s.id
   WHERE s.status = 'COMPLETED' AND s.completed_at >= $1 AND s.completed_at < $2 AND ($3::uuid IS NULL OR s.branch_id = $3)
  UNION ALL
  SELECT r.branch_id, i.product_id, r.processed_at, FALSE, ri.condition <> 'RESELLABLE', ri.quantity,
         ri.quantity * i.unit_sale_price, ri.quantity * i.unit_cost_at_sale
    FROM sale_returns r JOIN return_items ri ON ri.sale_return_id = r.id JOIN sale_items i ON i.id = ri.sale_item_id
   WHERE r.status = 'PROCESSED' AND r.processed_at >= $1 AND r.processed_at < $2 AND ($3::uuid IS NULL OR r.branch_id = $3)`;

// Costs have four decimals, so they are added up exactly and rounded once, at the end.
const total = (value, filter) => `ROUND(COALESCE(SUM(${value}) FILTER (WHERE ${filter}), 0), 2)::text`;
const SUMS = `${total('l.amount', 'l.sold')} AS sales, ${total('l.amount', 'NOT l.sold')} AS returns,
  ${total('l.cost', 'l.sold')} AS "costSold", ${total('l.cost', 'NOT l.sold')} AS "costReturned",
  ${total('l.cost', 'l.damaged')} AS "damagedCost",
  COALESCE(SUM(l.quantity) FILTER (WHERE l.sold), 0)::int AS "unitsSold",
  COALESCE(SUM(l.quantity) FILTER (WHERE NOT l.sold), 0)::int AS "unitsReturned"`;

// Start and end of a month in the shops' timezone, and the part of the month before to compare with.
// A month still running is compared with the same part of the month before.
export async function findBounds(client, { month, timezone, now }) {
  const { rows } = await client.query(
    `WITH local AS (
       SELECT ($1 || '-01')::timestamp AS start, $3::timestamptz AT TIME ZONE $2 AS now
     ), ends AS (
       SELECT start, start + INTERVAL '1 month' AS finish, start - INTERVAL '1 month' AS before, now FROM local
     )
     SELECT start AT TIME ZONE $2 AS "from", finish AT TIME ZONE $2 AS "to", before AT TIME ZONE $2 AS "previousFrom",
            (CASE WHEN now >= start AND now < finish THEN LEAST(before + (now - start), start) ELSE start END) AT TIME ZONE $2 AS "previousTo"
       FROM ends`,
    [month, timezone, now],
  );
  return rows[0];
}

export async function findShops(client) {
  const { rows } = await client.query("SELECT id, name FROM branches WHERE location_type = 'SHOP' ORDER BY is_default DESC, name, id");
  return rows;
}

// One row for each shop with activity, and one for everything together (shopId is null).
export async function sumByShop(client, { from, to, shopId }) {
  const { rows } = await client.query(
    `SELECT l.branch_id AS "shopId", ${SUMS} FROM (${LINES}) l GROUP BY GROUPING SETS ((l.branch_id), ())`, [from, to, shopId],
  );
  return rows;
}

export async function sumByProduct(client, { from, to, shopId }) {
  const { rows } = await client.query(
    `SELECT p.id AS "productId", p.name, p.sku, p.category, ${SUMS}
       FROM (${LINES}) l JOIN products p ON p.id = l.product_id
      GROUP BY p.id ORDER BY p.name, p.id`, [from, to, shopId],
  );
  return rows;
}

// One row for each of the last months, including months without any activity.
export async function sumByMonth(client, { endMonth, count, timezone, shopId }) {
  const { rows } = await client.query(
    `WITH bounds AS (
       SELECT (($1 || '-01')::timestamp - make_interval(months => $2::int - 1)) AS first, ($1 || '-01')::timestamp AS last
     ), lines AS (
       ${LINES.replaceAll('$3', '$4').replaceAll('$2', "(SELECT (last + INTERVAL '1 month') AT TIME ZONE $3 FROM bounds)").replaceAll('$1', '(SELECT first AT TIME ZONE $3 FROM bounds)')}
     )
     SELECT to_char(m.month, 'YYYY-MM') AS month, ${SUMS}
       FROM bounds CROSS JOIN LATERAL generate_series(first, last, INTERVAL '1 month') AS m(month)
       LEFT JOIN lines l ON date_trunc('month', l.at AT TIME ZONE $3) = m.month
      GROUP BY m.month ORDER BY m.month`,
    [endMonth, count, timezone, shopId],
  );
  return rows;
}

// ---- Owner dashboard ----

// From the start of the first day to the end of today, in the shops' timezone.
export async function findDayBounds(client, { days, timezone, now }) {
  const { rows } = await client.query(
    `SELECT (date_trunc('day', $3::timestamptz AT TIME ZONE $2) - make_interval(days => $1::int - 1)) AT TIME ZONE $2 AS "from",
            (date_trunc('day', $3::timestamptz AT TIME ZONE $2) + INTERVAL '1 day') AT TIME ZONE $2 AS "to"`,
    [days, timezone, now],
  );
  return rows[0];
}

// Net sales (sales minus processed returns) in equal slices of time, starting at "from".
export async function sumBySlice(client, { from, to, shopId, timezone, step, count }) {
  const { rows } = await client.query(
    `WITH slices AS (
       SELECT n, ($1::timestamptz AT TIME ZONE $4) + n * $5::interval AS start FROM generate_series(0, $6::int - 1) AS n
     )
     SELECT s.start AT TIME ZONE $4 AS "from",
            ROUND(COALESCE(SUM(CASE WHEN l.sold THEN l.amount ELSE -l.amount END), 0), 2)::text AS "netSales"
       FROM slices s
       LEFT JOIN (${LINES}) l ON l.at >= s.start AT TIME ZONE $4 AND l.at < (s.start + $5::interval) AT TIME ZONE $4
      GROUP BY s.n, s.start ORDER BY s.n`,
    [from, to, shopId, timezone, step, count],
  );
  return rows;
}

export async function countSalesByShop(client, { from, to }) {
  const { rows } = await client.query(
    `SELECT branch_id AS "shopId", COUNT(*)::int AS count FROM sales
      WHERE status = 'COMPLETED' AND completed_at >= $1 AND completed_at < $2 GROUP BY branch_id`,
    [from, to],
  );
  return rows;
}

// Products out of stock or at their reorder point, per shop. Same rule as the cashier dashboard alerts.
export async function countLowStockByShop(client) {
  const { rows } = await client.query(
    `SELECT s.id AS "shopId", COUNT(*)::int AS count
       FROM branches s CROSS JOIN products p
       LEFT JOIN branch_stock_balances b ON b.branch_id = s.id AND b.product_id = p.id
       LEFT JOIN inventory_policies pol ON pol.branch_id = s.id AND pol.product_id = p.id
      WHERE s.location_type = 'SHOP' AND p.active
        AND COALESCE(b.on_hand - b.reserved, 0) <= COALESCE(pol.reorder_point, p.reorder_point, 0)
      GROUP BY s.id`,
  );
  return rows;
}

// The latest audited actions from every service (sales, returns, transfers, pricing). Never the metadata.
export async function findActivity(client, { shopId, limit }) {
  const { rows } = await client.query(
    `SELECT a.id, a.operation, a.entity_type AS "entityType", a.created_at AS at,
            u.display_name AS "actorName", b.name AS "shopName"
       FROM audit_log a
       LEFT JOIN app_users u ON u.id = a.actor_id
       LEFT JOIN branches b ON b.id = a.branch_id
      WHERE $1::uuid IS NULL OR a.branch_id = $1
      ORDER BY a.created_at DESC, a.id LIMIT $2`,
    [shopId, limit],
  );
  return rows;
}
