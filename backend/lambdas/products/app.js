import express from "express";
import productRoutes from "./routes/productRoutes.js";
import {
  pricingRulesRoutes, productPricingRoutes, repricingRoutes
} from "./pricing/pricingRoutes.js";
import { productDashboardRoutes } from "./routes/productDashboardRoutes.js";
import { ownerAdminRoutes } from "../../shared/owner/ownerAdminRoutes.js";
import { ownerApprovalRoutes } from "./pricing/ownerApprovalRoutes.js";
import { pool } from "../../shared/database/database.js";

const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));

app.get("/health", (req, res) => {
  res.status(200).json({
    service: "products",
    status: "ok",
    message: "Team 15 Products backend is running"
  });
});

// Health = the Node process is alive. Readiness = Neon can be reached.
// Neither endpoint returns credentials or business data.
app.get("/ready", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    return res.status(200).json({ service: "products", status: "ready" });
  } catch {
    return res.status(503).json({ service: "products", status: "database_unavailable" });
  }
});

app.use("/api/products", productRoutes);
app.use("/api/products", productPricingRoutes);
app.use("/api/pricing", pricingRulesRoutes);
app.use("/api/repricing", repricingRoutes);
app.use("/api/dashboard/products", productDashboardRoutes);
app.use("/api/owner/approvals", ownerApprovalRoutes);
app.use("/api/owner", ownerAdminRoutes);

app.use((req, res) => res.status(404).json({
  code: "NOT_FOUND", message: "Products API route not found."
}));

app.use((error, _req, res, _next) => {
  if (error?.status === 400 || error instanceof SyntaxError) {
    return res.status(400).json({ code: "INVALID_JSON", message: "Request body must be valid JSON." });
  }
  console.error("Products API unhandled error:", error?.code || error?.name || "UNKNOWN");
  return res.status(500).json({ code: "INTERNAL_ERROR", message: "An unexpected server error occurred." });
});

export default app;
