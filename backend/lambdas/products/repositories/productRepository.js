import { pool } from "../../../shared/database/database.js";

const PRODUCT_COLUMNS = `
  id, sku, barcode, name, category, active,
  selling_price, reorder_point, created_at
`;

async function auditProduct(db, actorId, operation, productId, metadata = {}) {
  // The protected HTTP controllers always pass a Neon-verified actor ID.
  // Optional for older offline import/maintenance helpers, never for HTTP.
  if (actorId === undefined) return;
  await db.query(
    `INSERT INTO public.audit_log (actor_id, operation, entity_type, entity_id, metadata)
     VALUES ($1, $2, 'PRODUCT', $3, $4::jsonb)`,
    [actorId, operation, productId, JSON.stringify(metadata)]
  );
}

export async function findAllProducts() {
  const result = await pool.query(`
    SELECT ${PRODUCT_COLUMNS}
    FROM public.products
    ORDER BY name ASC, id ASC
  `);
  return result.rows;
}

export async function findProductById(id) {
  const result = await pool.query(
    `SELECT ${PRODUCT_COLUMNS} FROM public.products WHERE id = $1`,
    [id]
  );
  return result.rows[0] ?? null;
}

export async function findActiveCategories() {
  const result = await pool.query(`
    SELECT name
    FROM public.product_categories
    WHERE active = TRUE
    ORDER BY name ASC
  `);
  return result.rows.map((row) => row.name);
}

export async function findActiveCategoryByName(category) {
  const result = await pool.query(
    `
      SELECT name
      FROM public.product_categories
      WHERE name = $1 AND active = TRUE
    `,
    [category]
  );
  return result.rows[0] ?? null;
}

// Retained for the separate Product Details & Pricing workflow.
export async function findActivePricingRuleByCategory(category) {
  const result = await pool.query(
    `
      SELECT id, category, minimum_margin_percent, target_margin_percent
      FROM public.pricing_rules
      WHERE scope = 'CATEGORY' AND category = $1 AND active = TRUE
    `,
    [category]
  );
  return result.rows[0] ?? null;
}

export async function insertProduct(product, actorId) {
  const { name, sku, barcode, category, reorder_point } = product;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Selling price and stock begin at zero. Never accept an initial price here.
    const result = await client.query(
      `
        INSERT INTO public.products (
          name, sku, barcode, category, selling_price, reorder_point
        ) VALUES ($1, $2, $3, $4, 0.00, $5)
        RETURNING ${PRODUCT_COLUMNS}
      `,
      [name, sku, barcode, category, reorder_point]
    );

    const newProduct = result.rows[0];

    await client.query(
      `INSERT INTO public.stock_balances (product_id) VALUES ($1)`,
      [newProduct.id]
    );

    await client.query(
      `
        INSERT INTO public.branch_stock_balances (branch_id, product_id)
        SELECT id, $1 FROM public.branches WHERE active = TRUE
      `,
      [newProduct.id]
    );

    await auditProduct(client, actorId, "PRODUCT_CREATED", newProduct.id,
      { sku: newProduct.sku, category: newProduct.category });

    await client.query("COMMIT");
    return newProduct;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Only the five allowed catalogue fields can be written by this function.
// Never interpolate an arbitrary client-supplied SQL column name.
export async function updateProductDetails(id, changes, actorId) {
  const allowedFields = ["name", "sku", "barcode", "category", "reorder_point"];
  const fields = allowedFields.filter((field) => Object.hasOwn(changes, field));
  const parameters = [id, ...fields.map((field) => changes[field])];
  const assignments = fields
    .map((field, index) => `${field} = $${index + 2}`)
    .join(", ");

  if (fields.length === 0) {
    return findProductById(id);
  }

  // A priced product must not be silently moved to a category with a
  // different Owner margin rule. Category changes need price = 0 first.
  let categoryGuard = "";
  if (Object.hasOwn(changes, "category")) {
    parameters.push(changes.category);
    categoryGuard = ` AND (category = $${parameters.length} OR selling_price = 0)`;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `UPDATE public.products
         SET ${assignments}
       WHERE id = $1${categoryGuard}
       RETURNING ${PRODUCT_COLUMNS}`,
      parameters
    );
    const updated = result.rows[0] ?? null;
    if (updated) {
      await auditProduct(client, actorId, "PRODUCT_UPDATED", id,
        { changed_fields: fields });
    }
    await client.query("COMMIT");
    return updated;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function setProductActive(id, active, actorId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `UPDATE public.products
          SET active = $2
        WHERE id = $1
        RETURNING ${PRODUCT_COLUMNS}`,
      [id, active]
    );
    const updated = result.rows[0] ?? null;
    if (updated) {
      await auditProduct(client, actorId,
        active ? "PRODUCT_REACTIVATED" : "PRODUCT_ARCHIVED", id);
    }
    await client.query("COMMIT");
    return updated;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Identifiers below come ONLY from PostgreSQL's own foreign-key catalogue,
// never from the HTTP request. Quote them in case a teammate adds a table
// whose name needs quoting.
function quoteIdentifier(identifier) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function inspectDeletionEligibility(client, id, lockProduct = false) {
  const productResult = await client.query(
    `SELECT id, name, sku, barcode FROM public.products WHERE id = $1${
      lockProduct ? " FOR UPDATE" : ""
    }`,
    [id]
  );
  const product = productResult.rows[0];
  if (!product) {
    return { status: "not_found", can_delete: false, reason: "Product not found." };
  }

  // These are the ONLY two tables whose rows are created automatically when
  // a product is registered. Their untouched, empty rows may be removed.
  const stock = await client.query(
    `SELECT on_hand, reserved, moving_average_cost, version
     FROM public.stock_balances WHERE product_id = $1${lockProduct ? " FOR UPDATE" : ""}`,
    [id]
  );
  const branchStock = await client.query(
    `SELECT on_hand, reserved, version
     FROM public.branch_stock_balances WHERE product_id = $1${lockProduct ? " FOR UPDATE" : ""}`,
    [id]
  );

  const balanceChanged = (row) =>
    Number(row.on_hand) !== 0 || Number(row.reserved) !== 0 ||
    Number(row.moving_average_cost ?? 0) !== 0 || String(row.version) !== "0";

  if (stock.rows.some(balanceChanged) || branchStock.rows.some(balanceChanged)) {
    return {
      status: "in_use",
      can_delete: false,
      reason: "This product has stock or evidence of inventory activity. Archive it instead."
    };
  }

  // Outbox records do not have a foreign key, but may still be waiting to be
  // processed by other services. Keep the product if such a record exists.
  const outbox = await client.query(
    "SELECT 1 FROM public.outbox_events WHERE aggregate_id = $1 LIMIT 1",
    [id]
  );
  if (outbox.rowCount > 0) {
    return {
      status: "in_use",
      can_delete: false,
      reason: "An integration event refers to this product. Archive it instead."
    };
  }

  // Discover *all* foreign keys to products, including future tables added by
  // teammates. Do not rely on an incomplete hand-written list of sales tables,
  // or on ON DELETE defaults (a future FK might use CASCADE).
  const foreignKeys = await client.query(`
    SELECT child_ns.nspname AS child_schema,
           child_table.relname AS child_table,
           child_column.attname AS child_column,
           parent_column.attname AS parent_column,
           array_length(fk.conkey, 1) AS child_column_count
    FROM pg_catalog.pg_constraint AS fk
    JOIN pg_catalog.pg_class AS child_table ON child_table.oid = fk.conrelid
    JOIN pg_catalog.pg_namespace AS child_ns ON child_ns.oid = child_table.relnamespace
    LEFT JOIN pg_catalog.pg_attribute AS child_column
      ON child_column.attrelid = fk.conrelid AND child_column.attnum = fk.conkey[1]
    LEFT JOIN pg_catalog.pg_attribute AS parent_column
      ON parent_column.attrelid = fk.confrelid AND parent_column.attnum = fk.confkey[1]
    WHERE fk.contype = 'f' AND fk.confrelid = 'public.products'::regclass
  `);

  for (const relation of foreignKeys.rows) {
    const isAutoBalance = relation.child_schema === "public" &&
      ["stock_balances", "branch_stock_balances"].includes(relation.child_table) &&
      relation.child_column === "product_id" && relation.parent_column === "id" &&
      Number(relation.child_column_count) === 1;
    if (isAutoBalance) continue;

    const parentValue = product[relation.parent_column];
    if (Number(relation.child_column_count) !== 1 ||
        !relation.child_column ||
        !["id", "sku", "barcode"].includes(relation.parent_column)) {
      return {
        status: "in_use",
        can_delete: false,
        reason: "A database relationship requires review before permanent deletion. Archive it instead."
      };
    }

    const table = `${quoteIdentifier(relation.child_schema)}.${quoteIdentifier(relation.child_table)}`;
    const column = quoteIdentifier(relation.child_column);
    const references = await client.query(
      `SELECT 1 FROM ${table} WHERE ${column} = $1 LIMIT 1`,
      [parentValue]
    );
    if (references.rowCount > 0) {
      return {
        status: "in_use",
        can_delete: false,
        reason: `This product is referenced by ${relation.child_table} records. Archive it to preserve them.`
      };
    }
  }

  return { status: "eligible", can_delete: true, reason: "No transaction or stock history found." };
}

export async function findProductDeletionEligibility(id) {
  return inspectDeletionEligibility(pool, id);
}

export async function deleteProductIfEligible(id, actorId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Lock the parent row: concurrent child FK inserts must wait until commit.
    // Inspect all references again even if the UI already checked eligibility.
    const eligibility = await inspectDeletionEligibility(client, id, true);
    if (!eligibility.can_delete) {
      await client.query("ROLLBACK");
      return eligibility;
    }

    // Removing only the initial zero-balance setup is safe; business rows are
    // never cascaded or otherwise deleted by this endpoint.
    await client.query("DELETE FROM public.branch_stock_balances WHERE product_id = $1", [id]);
    await client.query("DELETE FROM public.stock_balances WHERE product_id = $1", [id]);
    const deleted = await client.query(
      "DELETE FROM public.products WHERE id = $1 RETURNING id, name, sku",
      [id]
    );

    // Preserve a minimal audit trail even though the catalogue record is gone.
    await client.query(
      `INSERT INTO public.audit_log (operation, entity_type, entity_id, metadata, actor_id)
       VALUES ('PERMANENT_DELETE', 'PRODUCT', $1,
               jsonb_build_object('sku', $2::text, 'name', $3::text), $4)`,
      [deleted.rows[0].id, deleted.rows[0].sku, deleted.rows[0].name, actorId ?? null]
    );
    await client.query("COMMIT");
    return { status: "deleted", can_delete: true, product: deleted.rows[0] };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
