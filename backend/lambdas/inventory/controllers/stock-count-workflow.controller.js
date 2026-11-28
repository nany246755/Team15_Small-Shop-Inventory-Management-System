
import {
  createStockCountWorkflow,
  reviewStockCountWorkflow,
} from "../services/stock-count-workflow.service.js";
import { validateAuditBranchCode } from "../services/stock-count-audit.service.js";
import { findCountableProducts } from "../repositories/stock-count-workflow.repository.js";

function requireAuthentication(req, res) {
  // Only trusted Cognito middleware may set req.auth.
  if (!req.auth?.userId) {
    res.status(401).json({
      error: "Authentication required",
    });
    return false;
  }

  return true;
}

function handleError(error, res, next) {
  if (
    Number.isInteger(error.statusCode) &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  ) {
    return res.status(error.statusCode).json({
      error: error.message,
    });
  }

  return next(error);
}

export async function getStockCountProducts(req, res, next) {
  if (!requireAuthentication(req, res)) return;

  try {
    const branchCode = validateAuditBranchCode(req.params.branchCode);
    const products = await findCountableProducts(branchCode);
    return res.json({ products });
  } catch (error) {
    return handleError(error, res, next);
  }
}

export async function postStockCount(req, res, next) {
  if (!requireAuthentication(req, res)) return;

  try {
    const result = await createStockCountWorkflow(
      req.body,
      req.auth.userId
    );

    return res.status(201).json(result);
  } catch (error) {
    return handleError(error, res, next);
  }
}

export async function patchStockCountReview(
  req,
  res,
  next
) {
  if (!requireAuthentication(req, res)) return;

  // Only an OWNER can approve or reject counts.
  if (req.auth.role !== "OWNER") {
    return res.status(403).json({
      error: "Owner access required",
    });
  }

  try {
    const result = await reviewStockCountWorkflow(
      req.params.countId,
      req.body,
      req.auth.userId
    );

    return res.status(200).json(result);
  } catch (error) {
    return handleError(error, res, next);
  }
}
