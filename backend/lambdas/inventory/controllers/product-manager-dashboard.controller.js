import { readProductManagerInventory } from "../repositories/product-manager-dashboard.repository.js";

export async function getProductManagerInventory(req, res, next) {
  if (!req.auth) return res.status(401).json({ error: "Authentication required" });
  if (req.auth.role !== "PRODUCT_MANAGER") {
    return res.status(403).json({ error: "Only Product Managers can read this dashboard summary." });
  }

  try {
    const summary = await readProductManagerInventory();
    return res.set("Cache-Control", "no-store").json(summary);
  } catch (error) {
    return next(error);
  }
}
