import { readOwnerDashboardApprovals, readProductDashboard } from "../repositories/productDashboardRepository.js";

// Service boundary for expanding product-specific dashboard policies.
export function productDashboardSnapshot(query, managerId) {
  return readProductDashboard(query, managerId);
}

export function ownerDashboardApprovals(query) {
  return readOwnerDashboardApprovals(query);
}
