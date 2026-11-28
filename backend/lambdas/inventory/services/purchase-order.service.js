import {
  insertPurchaseOrder,
  findSuppliers,
  findSupplierProducts,
  findPurchaseOrders,
} from "../repositories/purchase-order.repository.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  throw error;
}

export async function getSupplierCatalog() {
  const suppliers = await findSuppliers();

  return {
    totalSuppliers: suppliers.length,
    suppliers,
  };
}

export async function getSupplierProducts(supplierId) {
  if (typeof supplierId !== "string" || !UUID_PATTERN.test(supplierId)) {
    badRequest("Invalid supplier ID");
  }

  return { products: await findSupplierProducts(supplierId) };
}

export async function getPurchaseOrderOverview(
  branchCode = "CENTRAL_WAREHOUSE"
) {
  const rows = await findPurchaseOrders(branchCode);
  const orders = new Map();

  for (const row of rows) {
    if (!orders.has(row.id)) {
      orders.set(row.id, {
        id: row.id,
        status: row.status,
        createdAt: row.createdAt,
        expectedDeliveryDate: row.expectedDeliveryDate,
        decisionReason: row.decisionReason,

        branchCode: row.branchCode,
        branchName: row.branchName,

        supplierId: row.supplierId,
        supplierName: row.supplierName,

        items: [],
        totalAmount: 0,
        totalOrderedUnits: 0,
        totalReceivedUnits: 0,
      });
    }

    const order = orders.get(row.id);

    if (row.itemId) {
      const orderedQty = Number(row.orderedQty);
      const receivedQty = Number(row.receivedQty);
      const unitCost = Number(row.unitCost);

      order.items.push({
        id: row.itemId,
        productId: row.productId,
        sku: row.sku,
        name: row.productName,
        orderedQty,
        receivedQty,
        remainingQty: orderedQty - receivedQty,
        unitCost,
      });

      order.totalOrderedUnits += orderedQty;
      order.totalReceivedUnits += receivedQty;
      order.totalAmount += orderedQty * unitCost;
    }
  }

  const purchaseOrders = [...orders.values()];

  return {
    branchCode,
    summary: {
      totalOrders: purchaseOrders.length,
      draftOrders: purchaseOrders.filter(
        (order) => order.status === "DRAFT"
      ).length,
      pendingOrders: purchaseOrders.filter(
        (order) =>
          ["SUBMITTED", "APPROVED", "PLACED"].includes(
            order.status
          )
      ).length,
      partialOrders: purchaseOrders.filter(
        (order) => order.status === "PARTIAL"
      ).length,
      receivedOrders: purchaseOrders.filter(
        (order) => order.status === "RECEIVED"
      ).length,
    },
    purchaseOrders,
  };
}


export function validatePurchaseOrderInput(input) {
  if (!input || typeof input !== "object" ||
      Array.isArray(input)) {
    badRequest("Invalid request body");
  }

  const {
    supplierId,
    branchCode,
    expectedDeliveryDate,
    items,
  } = input;

  if (typeof supplierId !== "string" ||
      !UUID_PATTERN.test(supplierId)) {
    badRequest("Invalid supplier ID");
  }

  if (
    typeof branchCode !== "string" ||
    !/^[A-Z0-9_]{1,80}$/.test(branchCode)
  ) {
    badRequest("Invalid warehouse code");
  }

  if (
    expectedDeliveryDate != null &&
    (
      typeof expectedDeliveryDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(expectedDeliveryDate) ||
      Number.isNaN(Date.parse(
        `${expectedDeliveryDate}T00:00:00Z`
      )) ||
      new Date(
        `${expectedDeliveryDate}T00:00:00Z`
      ).toISOString().slice(0, 10) !== expectedDeliveryDate
    )
  ) {
    badRequest("Expected delivery date must be YYYY-MM-DD");
  }

  if (
    !Array.isArray(items) ||
    items.length < 1 ||
    items.length > 100
  ) {
    badRequest("Provide between 1 and 100 order items");
  }

  const seen = new Set();

  const validatedItems = items.map((item) => {
    if (!item || typeof item !== "object") {
      badRequest("Invalid purchase-order item");
    }

    if (
      typeof item.productId !== "string" ||
      !UUID_PATTERN.test(item.productId)
    ) {
      badRequest("Invalid product ID");
    }

    const productId = item.productId.toLowerCase();

    if (seen.has(productId)) {
      badRequest("Duplicate products are not allowed");
    }

    seen.add(productId);

    if (
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 100000
    ) {
      badRequest("Quantity must be between 1 and 100000");
    }

    // Money is passed as a decimal string to PostgreSQL.
    const unitCost = String(item.unitCost ?? "");

    if (
      !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/.test(unitCost)
    ) {
      badRequest("Unit cost must be a non-negative amount");
    }

    return {
      productId,
      quantity: item.quantity,
      unitCost,
    };
  });

  return {
    supplierId: supplierId.toLowerCase(),
    branchCode,
    expectedDeliveryDate:
      expectedDeliveryDate || null,
    items: validatedItems,
  };
}

export async function createPurchaseOrder(
  input,
  authenticatedUserId
) {
  const validated = validatePurchaseOrderInput(input);

  const order = await insertPurchaseOrder({
    ...validated,
    createdBy: authenticatedUserId,
  });

  return {
    id: order.id,
    status: order.status,
    createdAt: order.created_at,
    expectedDeliveryDate:
      order.expected_delivery_date,
  };
}
