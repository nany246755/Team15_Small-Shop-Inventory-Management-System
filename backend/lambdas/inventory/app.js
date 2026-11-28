import express from "express";
import cors from "cors";
import warehouseRoutes from "./routes/warehouse.routes.js";
import { attachSignedInUser } from "./middleware/attachSignedInUser.js";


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

// Require Cognito authentication for the production Inventory API.
// attachSignedInUser cryptographically verifies the bearer token and reads Neon permissions.
app.use("/api/inventory", (req, res, next) => {
  if (process.env.NODE_ENV === "production" && !req.get("authorization")) {
    return res.status(401).json({ error: "Authentication required" });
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
