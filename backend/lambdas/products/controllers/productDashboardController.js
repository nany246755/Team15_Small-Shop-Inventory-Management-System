import { respondDashboardRead } from "../../../shared/dashboard/dashboardHttp.js";
import { ownerDashboardApprovals, productDashboardSnapshot } from "../services/productDashboardService.js";

export function getProductDashboard(_req, res) {
  return respondDashboardRead(res, (query) => productDashboardSnapshot(query, res.locals.pricingActor.id));
}

export function getOwnerDashboardApprovals(_req, res) {
  return respondDashboardRead(res, ownerDashboardApprovals);
}
