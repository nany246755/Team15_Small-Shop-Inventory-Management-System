import {
  findAllProducts,
  findProductById,
  findActiveCategories,
  findActiveCategoryByName,
  insertProduct,
  updateProductDetails,
  setProductActive,
  findProductDeletionEligibility,
  deleteProductIfEligible
} from "../repositories/productRepository.js";

import { validateProductIdentifiers } from "../models/productValidation.js";

const EDITABLE_FIELDS = ["name", "sku", "barcode", "category", "reorder_point"];

export function isValidProductId(id) {
  return typeof id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

function parseReorderPoint(value) {
  const text = typeof value === "number" || typeof value === "string"
    ? String(value).trim()
    : "";
  const number = /^\d+$/.test(text) ? Number(text) : NaN;

  if (!Number.isSafeInteger(number) || number > 2147483647) {
    return { valid: false };
  }
  return { valid: true, value: number };
}

export async function getProducts() {
  return findAllProducts();
}

export async function getActiveCategories() {
  return findActiveCategories();
}

export async function getProductById(id) {
  return findProductById(id);
}

export async function validateNewProductDetails(data) {
  const identifiers = validateProductIdentifiers(data);
  if (!identifiers.valid) return identifiers;

  const errors = {};
  const rawPrice = data.selling_price;
  const zeroPriceIsValid =
    rawPrice === undefined ||
    (typeof rawPrice === "number" && rawPrice === 0) ||
    (typeof rawPrice === "string" && /^0+(\.0{1,2})?$/.test(rawPrice.trim()));

  if (!zeroPriceIsValid) {
    errors.selling_price =
      "New products must start at 0.00. Set the selling price after receiving stock.";
  }

  const reorder = parseReorderPoint(data.reorder_point ?? 0);
  if (!reorder.valid) {
    errors.reorder_point = "Reorder point must be a nonnegative integer.";
  }

  if (Object.keys(errors).length > 0) return { valid: false, errors };

  const category = await findActiveCategoryByName(identifiers.value.category);
  if (!category) {
    return {
      valid: false,
      errors: { category: "Product category does not exist or is inactive." }
    };
  }

  return {
    valid: true,
    errors: {},
    value: {
      ...identifiers.value,
      selling_price: "0.00",
      reorder_point: reorder.value
    }
  };
}

export async function createProduct(data, actorId) {
  const validation = await validateNewProductDetails(data);
  if (!validation.valid) {
    return { created: false, errors: validation.errors };
  }

  const product = await insertProduct(validation.value, actorId);
  return { created: true, product };
}

export async function editProduct(id, data, actorId) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { status: 400, errors: { body: "A product object is required." } };
  }

  const suppliedFields = Object.keys(data);
  if (suppliedFields.length === 0) {
    return { status: 400, errors: { body: "Provide at least one field to update." } };
  }

  const forbiddenFields = suppliedFields.filter((field) => !EDITABLE_FIELDS.includes(field));
  if (forbiddenFields.length > 0) {
    return {
      status: 400,
      errors: {
        fields: `These fields cannot be changed in Product Catalogue: ${forbiddenFields.join(", ")}. Price changes belong to Product Details & Pricing.`
      }
    };
  }

  const current = await findProductById(id);
  if (!current) return { status: 404, message: "Product not found." };

  const merged = { ...current, ...data };
  const identifiers = validateProductIdentifiers(merged);
  if (!identifiers.valid) return { status: 400, errors: identifiers.errors };

  const changes = {};
  for (const field of ["name", "sku", "barcode", "category"]) {
    if (Object.hasOwn(data, field)) changes[field] = identifiers.value[field];
  }

  if (Object.hasOwn(data, "reorder_point")) {
    const reorder = parseReorderPoint(data.reorder_point);
    if (!reorder.valid) {
      return {
        status: 400,
        errors: { reorder_point: "Reorder point must be a nonnegative integer." }
      };
    }
    changes.reorder_point = reorder.value;
  }

  if (Object.hasOwn(changes, "category") && changes.category !== current.category) {
    if (Number(current.selling_price) > 0) {
      return {
        status: 409,
        message: "A priced product cannot change category here. Review its price and the new category's Owner margin rule in the pricing workflow first."
      };
    }
    const category = await findActiveCategoryByName(changes.category);
    if (!category) {
      return {
        status: 400,
        errors: { category: "Product category does not exist or is inactive." }
      };
    }
  }

  const updated = await updateProductDetails(id, changes, actorId);
  if (!updated) {
    // The row may have disappeared or become priced in another request.
    const stillExists = await findProductById(id);
    if (!stillExists) return { status: 404, message: "Product not found." };
    return {
      status: 409,
      message: "The product changed while you were editing it. Refresh and try again."
    };
  }
  return { status: 200, product: updated };
}

export async function changeProductActiveStatus(id, active, actorId) {
  if (active) {
    const current = await findProductById(id);
    if (!current) return { status: 404, message: "Product not found." };
    const category = await findActiveCategoryByName(current.category);
    if (!category) {
      return {
        status: 409,
        message: "Cannot reactivate a product whose category is inactive."
      };
    }
  }
  const product = await setProductActive(id, active, actorId);
  if (!product) return { status: 404, message: "Product not found." };
  return { status: 200, product };
}

export async function getDeletionEligibility(id) {
  return findProductDeletionEligibility(id);
}

export async function permanentlyDeleteUnusedProduct(id, actorId) {
  return deleteProductIfEligible(id, actorId);
}
