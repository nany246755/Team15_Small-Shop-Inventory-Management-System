import express from "express";
import cors from "cors";

import warehouseRoutes from "./routes/warehouse.routes.js";
import { attachSignedInUser } from "./middleware/attachSignedInUser.js";
import { getProductManagerInventory } from "./controllers/product-manager-dashboard.controller.js";

const app = express();

app.disable("x-powered-by");

// =====================================
// CORS CONFIGURATION
// =====================================

// Allow local development and the deployed Floci S3 frontend.
const allowedOrigins = [
  "http://localhost:5173",
  process.env.FRONTEND_ORIGIN ||
    "http://team15-stock-frontend.s3-website-us-east-1.localhost:4566",
];

app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// =====================================
// REQUEST BODY
// =====================================

app.use(express.json({ limit: "100kb" }));

// =====================================
// HEALTH CHECK
// =====================================

// Health checks do not require authentication.
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    module: "inventory",
  });
});

// =====================================
// COGNITO AUTHENTICATION
// =====================================

// Protect all Inventory API endpoints.
//
// attachSignedInUser must verify the Cognito access token
// and establish the signed-in user's permissions.
//
// Individual controllers must also enforce role-based
// permissions for their operations.

app.use("/api/inventory", attachSignedInUser);

// =====================================
// PRODUCT MANAGER DASHBOARD
// =====================================

// Protected Inventory dashboard endpoint.
// Returns Inventory information for the Product Manager.

app.get(
  "/api/inventory/dashboard/product-manager",
  getProductManagerInventory
);

// =====================================
// INVENTORY ROUTES
// =====================================

// Warehouse management, stock operations,
// purchase orders, transfers and other Inventory routes.

app.use("/api/inventory", warehouseRoutes);

// =====================================
// NOT FOUND HANDLER
// =====================================

app.use((req, res) => {
  res.status(404).json({
    error: "Route not found",
  });
});

// =====================================
// ERROR HANDLER
// =====================================

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const status = Number(err?.status ?? err?.statusCode ?? 500);

  // Preserve authentication and validation status codes.
  if (status >= 400 && status < 500) {
    return res.status(status).json({
      error: err?.expose
        ? err.message
        : status === 401
          ? "Authentication required"
          : status === 403
            ? "Access denied"
            : "Request rejected",
    });
  }

  console.error("Inventory API error:", err?.message);

  return res.status(500).json({
    error: "Internal server error",
  });
});

export default app;