// Product Lambda owns catalogue, pricing proposals and Owner price approvals.
// Read-only views: never create/change a price or bypass the pricing workflow.
const number = (value) => Number(value ?? 0);

export async function readProductDashboard(query, managerId) {
  const catalogue = (await query(`/* dashboard:products:catalogue */
    SELECT COUNT(*)::int AS active_products,
           (SELECT COUNT(*)::int FROM public.product_categories
             WHERE active = TRUE) AS categories,
           COUNT(*) FILTER (WHERE selling_price = 0)::int AS unpriced_products
      FROM products WHERE active = TRUE`, [])).rows[0];

  const batches = (await query(`/* dashboard:products:workqueue */
    SELECT b.id, b.reason, b.status, COUNT(i.id)::int AS items
      FROM repricing_batches b
      LEFT JOIN repricing_batch_items i ON i.batch_id = b.id
     WHERE b.status IN ('DRAFT', 'SUBMITTED')
       AND b.requested_by = $1::uuid
     GROUP BY b.id ORDER BY b.created_at DESC, b.id DESC LIMIT 6`,
  [managerId])).rows;

  const unpriced = (await query(`/* dashboard:products:unpriced */
    SELECT id, name, sku FROM products
     WHERE active = TRUE AND selling_price = 0
     ORDER BY created_at DESC, id DESC LIMIT 6`, [])).rows;

  return {
    source: "neon",
    catalogue: {
      activeProducts: number(catalogue?.active_products),
      categories: number(catalogue?.categories),
      unpricedProducts: number(catalogue?.unpriced_products)
    },
    priceTasks: [
      ...batches.map((row) => ({
        id: row.id, product: row.reason, sku: `${number(row.items)} products`,
        task: "Repricing proposal", state: row.status === "DRAFT" ? "Draft prepared" : "Awaiting Owner"
      })),
      ...unpriced.map((row) => ({
        id: row.id, product: row.name, sku: row.sku,
        task: "Initial price pending", state: "Needs first price"
      }))
    ].slice(0, 8)
  };
}

export async function readOwnerDashboardApprovals(query) {
  const approvals = (await query(`/* dashboard:products:approvals */
    SELECT b.id, b.reason, b.created_at, u.display_name AS requester,
           COUNT(i.id)::int AS item_count
      FROM repricing_batches b JOIN app_users u ON u.id = b.requested_by
      LEFT JOIN repricing_batch_items i ON i.batch_id = b.id
     WHERE b.status = 'SUBMITTED'
     GROUP BY b.id, u.display_name ORDER BY b.created_at DESC, b.id DESC LIMIT 6`, [])).rows;
  const count = (await query(`/* dashboard:products:approval-count */
    SELECT COUNT(*)::int AS count FROM repricing_batches WHERE status = 'SUBMITTED'`, [])).rows[0]?.count;

  return {
    source: "neon",
    approvalCount: number(count),
    approvals: approvals.map((row) => ({
      id: row.id, title: row.reason,
      subtitle: `${number(row.item_count)} products · requested by ${row.requester}`,
      createdAt: row.created_at,
      kind: number(row.item_count) === 1 ? "Individual pricing" : "Bulk repricing"
    }))
  };
}
