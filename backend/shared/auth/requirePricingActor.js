import { pool } from "../database/database.js";
import { createTokenVerifier } from "./cognito.js";

// Shared authentication for Products, Pricing, and the product dashboard.
// Never trust role, actor_id, or Cognito subject sent in a request body/header.
// A valid Cognito access token is checked cryptographically and the app role
// comes from public.app_users (which an Owner provisions separately).
let verifierPromise;
async function getVerifier() {
  const userPoolId = process.env.COGNITO_USER_POOL_ID;
  const clientId = process.env.COGNITO_CLIENT_ID;
  if (!userPoolId || !clientId) return null;
  // The shared check: real AWS, or Floci when COGNITO_ENDPOINT is set.
  verifierPromise ??= Promise.resolve({
    verify: createTokenVerifier({
      userPoolId, clientId,
      endpoint: process.env.COGNITO_ENDPOINT,
      jwksEndpoint: process.env.COGNITO_JWKS_ENDPOINT
    })
  });
  return verifierPromise;
}

export async function requirePricingActor(req, res, next) {
  const authorization = req.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(authorization);
  if (!match) {
    return res.status(401).json({
      code: "AUTH_REQUIRED", message: "A Cognito access token is required."
    });
  }
  let verifier;
  try {
    verifier = await getVerifier();
  } catch (error) {
    console.error("Cognito verifier cannot start:", error.message);
    return res.status(503).json({
      code: "AUTH_UNAVAILABLE", message: "Cognito verification is not available."
    });
  }
  if (!verifier) {
    return res.status(503).json({
      code: "AUTH_NOT_CONFIGURED",
      message: "Configure COGNITO_USER_POOL_ID and COGNITO_CLIENT_ID first."
    });
  }

  let claims;
  try {
    claims = await verifier.verify(match[1]);
    if (!claims.sub) throw new Error("Token is missing subject");
  } catch {
    return res.status(401).json({
      code: "INVALID_TOKEN", message: "Invalid or expired Cognito access token."
    });
  }
  try {
    const userResult = await pool.query(
      `SELECT id, role, display_name,
              ARRAY(SELECT permission FROM public.role_permissions
                     WHERE role = app_users.role) AS permissions
         FROM public.app_users
        WHERE cognito_sub = $1 AND is_active = TRUE`,
      [claims.sub]
    );
    if (!userResult.rows.length) {
      return res.status(403).json({
        code: "USER_NOT_PROVISIONED",
        message: "Your Cognito account has no active application role."
      });
    }
    res.locals.pricingActor = userResult.rows[0];
    return next();
  } catch (error) {
    console.error("Pricing role lookup failed:", error);
    return res.status(503).json({
      code: "ROLE_LOOKUP_UNAVAILABLE", message: "Could not retrieve your application role."
    });
  }
}

export function requirePricingRole(...allowedRoles) {
  return (_req, res, next) => {
    const actor = res.locals.pricingActor;
    if (!actor || !allowedRoles.includes(actor.role)) {
      return res.status(403).json({
        code: "FORBIDDEN", message: "Your role cannot perform this pricing action."
      });
    }
    return next();
  };
}

// Permissions are looked up in Neon for every request; the browser never
// chooses its own permissions. Owner has '*' in the agreed role_permissions.
export function requireProductPermission(permission) {
  return (_req, res, next) => {
    const permissions = res.locals.pricingActor?.permissions;
    if (!Array.isArray(permissions) ||
        (!permissions.includes("*") && !permissions.includes(permission))) {
      return res.status(403).json({
        code: "FORBIDDEN", message: "Your role cannot perform this product action."
      });
    }
    return next();
  };
}
