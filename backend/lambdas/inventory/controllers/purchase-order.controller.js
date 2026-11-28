import {
  createPurchaseOrder,
  getSupplierCatalog,
  getSupplierProducts,
  getPurchaseOrderOverview,
} from "../services/purchase-order.service.js";

function requireOwner(req, res) {
  if (!req.auth?.userId) {
    res.status(401).json({ error: "Authentication required" });
    return false;
  }

  if (req.auth.role !== "OWNER") {
    res.status(403).json({ error: "Owner access required" });
    return false;
  }

  return true;
}

function handleError(error, res, next) {
  if (error.statusCode) {
    return res.status(error.statusCode).json({ error: error.message });
  }

  return next(error);
}

export async function getSuppliers(req, res, next) {
  try {
    const result = await getSupplierCatalog();

    return res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getProductsForSupplier(req, res, next) {
  if (!requireOwner(req, res)) return;

  try {
    return res.json(await getSupplierProducts(req.params.supplierId));
  } catch (error) {
    return handleError(error, res, next);
  }
}

export async function getPurchaseOrders(req, res, next) {
  try {
    const branchCode =
      req.query.branchCode ?? "CENTRAL_WAREHOUSE";

    if (
      typeof branchCode !== "string" ||
      !/^[A-Z0-9_]{1,80}$/.test(branchCode)
    ) {
      return res.status(400).json({
        error: "Invalid branchCode",
      });
    }

    const result = await getPurchaseOrderOverview(
      branchCode
    );

    return res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function postPurchaseOrder(req, res, next) {
  if (!requireOwner(req, res)) return;

  try {
    const result = await createPurchaseOrder(
      req.body,
      req.auth.userId
    );

    return res.status(201).json(result);
  } catch (error) {
    return handleError(error, res, next);
  }
}
