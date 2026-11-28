import express from "express";
import productRoutes from "./routes/productRoutes.js";
import {
  pricingRulesRoutes,
  productPricingRoutes,
  repricingRoutes
} from "./pricing/pricingRoutes.js";
import { productDashboardRoutes } from "./routes/productDashboardRoutes.js";
import { ownerAdminRoutes } from "../../shared/owner/ownerAdminRoutes.js";
import { ownerApprovalRoutes } from "./pricing/ownerApprovalRoutes.js";
import { pool } from "../../shared/database/database.js";

const app = express();

// =====================================
// EXPRESS CONFIGURATION
// =====================================

app.disable("x-powered-by");

app.use(express.json({ limit: "100kb" }));

// =====================================
// CORS PREFLIGHT FIX FOR FLOCI
// =====================================

// Floci may forward browser OPTIONS requests to the Lambda.
//
// OPTIONS requests are used by browsers to check whether
// cross-origin API requests are permitted.
//
// These preflight requests do not contain Cognito tokens.
//
// Allow OPTIONS requests before reaching protected routes.
// API Gateway is responsible for adding the configured
// Access-Control-Allow-* headers.
//
// IMPORTANT:
// Actual GET, POST, PUT, PATCH and DELETE requests
// still require Cognito authentication.

app.use((req, res, next) => {
  if (
    req.method === "OPTIONS" &&
    req.path.startsWith("/api/")
  ) {
    return res.status(204).end();
  }

  return next();
});

// =====================================
// HEALTH CHECK
// =====================================

app.get("/health", (req, res) => {
  res.status(200).json({
    service: "products",
    status: "ok",
    message: "Team 15 Products backend is running"
  });
});

// =====================================
// DATABASE READINESS CHECK
// =====================================

// Health = the Node process is alive.
// Readiness = Neon can be reached.
//
// Neither endpoint returns credentials
// or business data.

app.get("/ready", async (_req, res) => {
  try {
    await pool.query("SELECT 1");

    return res.status(200).json({
      service: "products",
      status: "ready"
    });

  } catch {
    return res.status(503).json({
      service: "products",
      status: "database_unavailable"
    });
  }
});

// =====================================
// PRODUCTS ROUTES
// =====================================

app.use("/api/products", productRoutes);

app.use("/api/products", productPricingRoutes);

// =====================================
// PRICING ROUTES
// =====================================

app.use("/api/pricing", pricingRulesRoutes);

app.use("/api/repricing", repricingRoutes);

// =====================================
// DASHBOARD ROUTES
// =====================================

app.use(
  "/api/dashboard/products",
  productDashboardRoutes
);

// =====================================
// OWNER ROUTES
// =====================================

app.use(
  "/api/owner/approvals",
  ownerApprovalRoutes
);

app.use("/api/owner", ownerAdminRoutes);

// =====================================
// 404 HANDLER
// =====================================

app.use((req, res) => {
  return res.status(404).json({
    code: "NOT_FOUND",
    message: "Products API route not found."
  });
});

// =====================================
// GLOBAL ERROR HANDLER
// =====================================

app.use((error, _req, res, _next) => {

  if (
    error?.status === 400 ||
    error instanceof SyntaxError
  ) {
    return res.status(400).json({
      code: "INVALID_JSON",
      message: "Request body must be valid JSON."
    });
  }

  console.error(
    "Products API unhandled error:",
    error?.code || error?.name || "UNKNOWN"
  );

  return res.status(500).json({
    code: "INTERNAL_ERROR",
    message: "An unexpected server error occurred."
  });
});

// =====================================
// EXPORT EXPRESS APP
// =====================================

export default app;