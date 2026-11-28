import { Router } from "express";
import { requirePricingActor, requireProductPermission } from "../../../shared/auth/requirePricingActor.js";
import {
  listProducts,
  listActiveCategories,
  getSingleProduct,
  createNewProduct,
  updateExistingProduct,
  archiveExistingProduct,
  reactivateExistingProduct,
  checkProductDeletionEligibility,
  deleteUnusedProduct
} from "../controllers/productController.js";

const router = Router();
router.use(requirePricingActor);
const canRead = requireProductPermission("PRODUCT_READ");
const canWrite = requireProductPermission("PRODUCT_WRITE");

router.get("/categories", canRead, listActiveCategories);
router.get("/", canRead, listProducts);
router.get("/:id/deletion-eligibility", canWrite, checkProductDeletionEligibility);
router.get("/:id", canRead, getSingleProduct);

router.post("/", canWrite, createNewProduct);
router.patch("/:id", canWrite, updateExistingProduct);
router.patch("/:id/archive", canWrite, archiveExistingProduct);
router.patch("/:id/reactivate", canWrite, reactivateExistingProduct);
router.delete("/:id", canWrite, deleteUnusedProduct);

export default router;
