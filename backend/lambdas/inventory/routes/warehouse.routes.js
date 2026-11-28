
import { Router } from "express";

import {
  getWarehouseStock,
  getReplenishment,
} from "../controllers/warehouse.controller.js";

import {
  getShopStock,
} from "../controllers/shop.controller.js";

import {
  getStockRequests,
  createStockRequest,
} from "../controllers/stock-request.controller.js";

import {
  getSuppliers,
  getProductsForSupplier,
  getPurchaseOrders,
  postPurchaseOrder,
} from "../controllers/purchase-order.controller.js";

import {
  patchPurchaseOrder,
  postPurchaseOrderReceiving,
} from "../controllers/purchase-order-workflow.controller.js";

import {
  getStockTransfers,
} from "../controllers/stock-transfer.controller.js";

import {
  postStockTransfer,
  patchStockTransferReview,
  postTransferDispatch,
  postTransferReceipt,
  postTransferCompletion,
} from "../controllers/stock-transfer-workflow.controller.js";

import {
  getStockCountAudit,
} from "../controllers/stock-count-audit.controller.js";


import {
  getStockCountProducts,
  postStockCount,
  patchStockCountReview,
} from "../controllers/stock-count-workflow.controller.js";


const router = Router();

// ========================================
// Screen 4 — Warehouse Inventory & Reorder
// ========================================

router.get(
  "/locations/:id/stock",
  getWarehouseStock
);

router.get(
  "/replenishment",
  getReplenishment
);

// ========================================
// Screen 5 — Shop Inventory & Requests
// ========================================

router.get(
  "/shops/:shopCode/stock",
  getShopStock
);

router.get(
  "/stock-requests",
  getStockRequests
);

router.post(
  "/stock-requests",
  createStockRequest
);

// ========================================
// Screen 6 — Purchase Orders & Receiving
// ========================================

router.get(
  "/suppliers",
  getSuppliers
);

router.get(
  "/suppliers/:supplierId/products",
  getProductsForSupplier
);

router.get(
  "/purchase-orders",
  getPurchaseOrders
);

router.post(
  "/purchase-orders",
  postPurchaseOrder
);

router.patch(
  "/purchase-orders/:orderId/status",
  patchPurchaseOrder
);

router.post(
  "/purchase-orders/:orderId/receive",
  postPurchaseOrderReceiving
);

// ========================================
// Screen 7 — Stock Transfers
// ========================================

router.get(
  "/stock-transfers",
  getStockTransfers
);

router.post(
  "/stock-transfers",
  postStockTransfer
);

router.patch(
  "/stock-transfers/:transferId/review",
  patchStockTransferReview
);

router.post(
  "/stock-transfers/:transferId/dispatch",
  postTransferDispatch
);

router.post(
  "/stock-transfers/:transferId/receive",
  postTransferReceipt
);

router.post(
  "/stock-transfers/:transferId/complete",
  postTransferCompletion
);

// ========================================
// Screen 8 — Stock Counts & Audit
// ========================================

router.get(
  "/stock-counts/overview",
  getStockCountAudit
);

router.get(
  "/stock-counts/products/:branchCode",
  getStockCountProducts
);

router.post(
  "/stock-counts",
  postStockCount
);

router.patch(
  "/stock-counts/:countId/review",
  patchStockCountReview
);


export default router;
