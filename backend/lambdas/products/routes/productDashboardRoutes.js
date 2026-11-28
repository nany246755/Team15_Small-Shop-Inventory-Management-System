import { Router } from "express";
import { requirePricingActor, requirePricingRole, requireProductPermission } from "../../../shared/auth/requirePricingActor.js";
import { getOwnerDashboardApprovals, getProductDashboard } from "../controllers/productDashboardController.js";

export const productDashboardRoutes = Router();
productDashboardRoutes.use(requirePricingActor);

productDashboardRoutes.get("/summary", requirePricingRole("PRODUCT_MANAGER"), requireProductPermission("PRODUCT_READ"), getProductDashboard);
productDashboardRoutes.get("/owner-approvals", requirePricingRole("OWNER"), getOwnerDashboardApprovals);
