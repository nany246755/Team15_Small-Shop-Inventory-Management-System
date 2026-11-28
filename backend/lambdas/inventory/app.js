import express from "express";
import cors from "cors";
import warehouseRoutes from "./routes/warehouse.routes.js";
import { attachSignedInUser } from "./middleware/attachSignedInUser.js";
import { getProductManagerInventory } from "./controllers/product-manager-dashboard.controller.js";


const app = express();

app.disable("x-powered-by");

// Local frontend development only.
app.use(cors({
  origin: "http://localhost:5173",
}));

app.use(express.json({ limit: "100kb" }));

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    module: "inventory",
  });
});

app.get("/api/inventory/dashboard/product-manager", attachSignedInUser, getProductManagerInventory);

// Do not expose unauthenticated demo endpoints in production.
// Cognito authentication will be added before deployment.
app.use("/api/inventory", (req, res, next) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(503).json({
      error: "Authentication integration required",
    });
  }
  next();
});

// Who is signed in, from the shared Cognito check. Owner-only actions read req.auth.
app.use("/api/inventory", attachSignedInUser);

app.use("/api/inventory", warehouseRoutes);

app.use((req, res) => {
  res.status(404).json({
    error: "Route not found",
  });
});

app.use((err, req, res, next) => {
  console.error("Inventory API error:", err.message);

  res.status(500).json({
    error: "Internal server error",
  });
});


export default app;
