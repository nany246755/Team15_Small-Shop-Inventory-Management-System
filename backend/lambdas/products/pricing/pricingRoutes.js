import { Router } from "express";
import {
  requirePricingActor, requirePricingRole, requireProductPermission
} from "../../../shared/auth/requirePricingActor.js";
import {
  applyBatch, approveBatch, createBatch, createIndividual, getBatch,
  getHistory, getPricing, getRules, listBatches, preview, putRule,
  rejectBatch, submitBatch
} from "./pricingController.js";

const readWrite = requirePricingRole("OWNER", "PRODUCT_MANAGER");
const ownerOnly = requirePricingRole("OWNER");
const canAdvise = requireProductPermission("PRICE_ADVICE");
const canPropose = requireProductPermission("REPRICE_PROPOSE");

export const productPricingRoutes = Router();
productPricingRoutes.use(requirePricingActor, readWrite);
productPricingRoutes.get("/:id/pricing", canAdvise, getPricing);
productPricingRoutes.get("/:id/price-history", canAdvise, getHistory);
productPricingRoutes.patch("/:id/pricing", canPropose, createIndividual);

export const pricingRulesRoutes = Router();
pricingRulesRoutes.use(requirePricingActor);
pricingRulesRoutes.get("/rules", readWrite, canAdvise, getRules);
pricingRulesRoutes.put("/rules/:category", ownerOnly, putRule);

export const repricingRoutes = Router();
repricingRoutes.use(requirePricingActor, readWrite, canPropose);
repricingRoutes.post("/preview", preview);
repricingRoutes.get("/batches", listBatches);
repricingRoutes.post("/batches", createBatch);
repricingRoutes.get("/batches/:id", getBatch);
repricingRoutes.patch("/batches/:id/submit", submitBatch);
repricingRoutes.patch("/batches/:id/approve", ownerOnly, approveBatch);
repricingRoutes.patch("/batches/:id/reject", ownerOnly, rejectBatch);
repricingRoutes.patch("/batches/:id/apply", ownerOnly, applyBatch);
