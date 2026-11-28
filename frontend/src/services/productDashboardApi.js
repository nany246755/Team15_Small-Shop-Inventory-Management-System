import { pricingRequest } from "./pricingApi.js";

// Uses the same refreshed Cognito access token as the existing pricing APIs.
export function makeProductDashboardApi(getAccessToken) {
  return {
    summary: (signal) => pricingRequest(
      "/api/dashboard/products/summary", getAccessToken, { signal }
    ),
    ownerApprovals: (signal) => pricingRequest(
      "/api/dashboard/products/owner-approvals", getAccessToken, { signal }
    )
  };
}
