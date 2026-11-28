import {
  DEMO_MANAGER_CATALOGUE, DEMO_MANAGER_PRICE_TASKS, DEMO_OWNER_APPROVALS
} from "./dashboardDemoData.js";

// Never use preview figures as a fallback after Cognito sign-in.
// The authenticated Product Manager screen intentionally withholds inventory
// and purchasing counts until protected cross-service reads are implemented.
export function deriveProductDashboardView({ authenticated, owner, loading, data, error }) {
  if (!authenticated) {
    return {
      status: "preview", error: null,
      catalogue: DEMO_MANAGER_CATALOGUE,
      priceTasks: DEMO_MANAGER_PRICE_TASKS,
      approvals: DEMO_OWNER_APPROVALS,
      approvalCount: DEMO_OWNER_APPROVALS.length
    };
  }
  const unavailable = (message, status = "error") => ({
    status, error: message, catalogue: null, priceTasks: [], approvals: [], approvalCount: null
  });
  if (error) return unavailable(error);
  if (loading) return unavailable(null, "loading");
  if (data?.source !== "neon") {
    return unavailable("The Products Lambda returned an unexpected response.");
  }
  if (owner) {
    if (!Array.isArray(data.approvals) || !Number.isInteger(data.approvalCount) || data.approvalCount < 0) {
      return unavailable("The pricing approvals response is invalid.");
    }
    return {
      status: "live", error: null, catalogue: null, priceTasks: [],
      approvals: data.approvals, approvalCount: data.approvalCount
    };
  }
  if (!data.catalogue ||
      ![data.catalogue.activeProducts, data.catalogue.categories, data.catalogue.unpricedProducts]
        .every((value) => Number.isInteger(value) && value >= 0) ||
      !Array.isArray(data.priceTasks)) {
    return unavailable("The Products Lambda returned an unexpected response.");
  }
  return {
    status: "live", error: null, catalogue: data.catalogue,
    priceTasks: data.priceTasks, approvals: [], approvalCount: null
  };
}
