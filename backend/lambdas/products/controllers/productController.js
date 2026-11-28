import {
  getProducts,
  getActiveCategories,
  getProductById,
  isValidProductId,
  createProduct,
  editProduct,
  changeProductActiveStatus,
  getDeletionEligibility,
  permanentlyDeleteUnusedProduct
} from "../services/productService.js";

function databaseError(res, error, operation) {
  if (error.code === "23505") {
    return res.status(409).json({
      message: "A product with this SKU or barcode already exists."
    });
  }

  if (error.code === "22P02") {
    return res.status(400).json({ message: "Invalid product ID." });
  }

  if (["23502", "23503", "23514"].includes(error.code)) {
    return res.status(400).json({
      message: "Product data violates a database constraint. Check the SKU, category, barcode and required fields."
    });
  }

  console.error(`Products API ${operation} error:`, error);
  return res.status(500).json({
    message: "An unexpected error occurred. Please try again."
  });
}

function requireValidId(req, res) {
  if (!isValidProductId(req.params.id)) {
    res.status(400).json({ message: "Invalid product ID." });
    return false;
  }
  return true;
}

export async function listProducts(req, res) {
  try {
    const products = await getProducts();
    return res.status(200).json({ count: products.length, products });
  } catch (error) {
    return databaseError(res, error, "list");
  }
}

export async function listActiveCategories(req, res) {
  try {
    const categories = await getActiveCategories();
    return res.status(200).json({ count: categories.length, categories });
  } catch (error) {
    return databaseError(res, error, "categories");
  }
}

export async function getSingleProduct(req, res) {
  if (!requireValidId(req, res)) return;
  try {
    const product = await getProductById(req.params.id);
    if (!product) return res.status(404).json({ message: "Product not found." });
    return res.status(200).json({ product });
  } catch (error) {
    return databaseError(res, error, "get-one");
  }
}

export async function createNewProduct(req, res) {
  try {
    const result = await createProduct(req.body, res.locals.pricingActor.id);
    if (!result.created) {
      return res.status(400).json({
        message: "Product validation failed.",
        errors: result.errors
      });
    }
    return res.status(201).json({
      message: "Product created successfully.",
      product: result.product
    });
  } catch (error) {
    return databaseError(res, error, "create");
  }
}

export async function updateExistingProduct(req, res) {
  if (!requireValidId(req, res)) return;
  try {
    const result = await editProduct(req.params.id, req.body, res.locals.pricingActor.id);
    if (result.status !== 200) {
      return res.status(result.status).json({
        message: result.message ?? "Product validation failed.",
        ...(result.errors ? { errors: result.errors } : {})
      });
    }
    return res.status(200).json({
      message: "Product updated successfully.",
      product: result.product
    });
  } catch (error) {
    return databaseError(res, error, "update");
  }
}

async function updateActiveStatus(req, res, active) {
  if (!requireValidId(req, res)) return;
  try {
    const result = await changeProductActiveStatus(req.params.id, active, res.locals.pricingActor.id);
    if (result.status !== 200) {
      return res.status(result.status).json({ message: result.message });
    }
    return res.status(200).json({
      message: active ? "Product reactivated successfully." : "Product archived successfully.",
      product: result.product
    });
  } catch (error) {
    return databaseError(res, error, active ? "reactivate" : "archive");
  }
}

export async function archiveExistingProduct(req, res) {
  return updateActiveStatus(req, res, false);
}

export async function reactivateExistingProduct(req, res) {
  return updateActiveStatus(req, res, true);
}

export async function checkProductDeletionEligibility(req, res) {
  if (!requireValidId(req, res)) return;
  try {
    const result = await getDeletionEligibility(req.params.id);
    if (result.status === "not_found") {
      return res.status(404).json({ message: result.reason });
    }
    return res.status(200).json({
      can_delete: result.can_delete,
      reason: result.reason
    });
  } catch (error) {
    return databaseError(res, error, "deletion-eligibility");
  }
}

export async function deleteUnusedProduct(req, res) {
  if (!requireValidId(req, res)) return;
  try {
    const result = await permanentlyDeleteUnusedProduct(req.params.id, res.locals.pricingActor.id);
    if (result.status === "not_found") {
      return res.status(404).json({ message: result.reason });
    }
    if (result.status === "in_use") {
      return res.status(409).json({
        message: result.reason,
        code: "PRODUCT_HAS_HISTORY"
      });
    }
    return res.status(200).json({
      message: "Unused product permanently deleted.",
      deleted_product: result.product
    });
  } catch (error) {
    // A teammate can add a referencing row between checks, or a new FK may
    // be introduced. Fail safely, without removing any business records.
    if (error.code === "23503") {
      return res.status(409).json({
        message: "This product has related records. Archive it instead.",
        code: "PRODUCT_HAS_HISTORY"
      });
    }
    return databaseError(res, error, "permanent-delete");
  }
}
