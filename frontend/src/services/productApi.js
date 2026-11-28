import { pricingRequest } from "./pricingApi.js";

// Products and Pricing share the same protected API origin. Get a fresh
// Cognito access token for EVERY catalogue read or mutation, including deletes.
// Never accept caller-supplied roles, subjects, or bearer headers.
export function makeProductApi(getAccessToken) {
  const request = (path, options = {}) => pricingRequest(path, getAccessToken, { ...options, service: "Products" });
  const read = async (path, field, signal) => {
    const result = await request(path, { signal });
    if (!result || !Array.isArray(result[field])) {
      throw new Error("The Products API returned an unexpected response. Refresh and try again.");
    }
    return result;
  };
  const write = (method, path, body) => request(path, { method, body });
  const idPath = (id) => `/api/products/${encodeURIComponent(id)}`;

  return {
    getAll: (signal) => read("/api/products", "products", signal),
    getCategories: (signal) => read("/api/products/categories", "categories", signal),
    getById: (id) => request(idPath(id)),
    create: (product) => write("POST", "/api/products", product),
    update: (id, changes) => write("PATCH", idPath(id), changes),
    archive: (id) => write("PATCH", `${idPath(id)}/archive`),
    reactivate: (id) => write("PATCH", `${idPath(id)}/reactivate`),
    getDeletionEligibility: (id) => request(`${idPath(id)}/deletion-eligibility`),
    delete: (id) => write("DELETE", idPath(id))
  };
}
