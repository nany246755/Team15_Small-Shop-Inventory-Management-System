import { createAuthenticate } from "../../../shared/auth/authenticate.js";
import { createTokenVerifier } from "../../../shared/auth/cognito.js";
import { pool } from "../config/database.js";

// Uses the team's shared sign-in check (the same one Sales and Products use).
// A request that sends a Cognito token gets req.auth = { userId, role, shopId } from app_users.
// A request without a token continues as before, so the read-only screens keep working;
// the actions that need a signed-in Owner (for example transfers) still refuse it.
let authenticate;
function getAuthenticate() {
  const { COGNITO_USER_POOL_ID: userPoolId, COGNITO_CLIENT_ID: clientId,
    COGNITO_ENDPOINT: endpoint, COGNITO_JWKS_ENDPOINT: jwksEndpoint } = process.env;
  if (!userPoolId || !clientId) return null;
  authenticate ??= createAuthenticate({ pool, verifyToken: createTokenVerifier({ userPoolId, clientId, endpoint, jwksEndpoint }) });
  return authenticate;
}

export async function attachSignedInUser(req, res, next) {
  if (!req.get("authorization")) return next();
  const check = getAuthenticate();
  if (!check) {
    return res.status(503).json({ error: "Sign-in check is not set up. Add the COGNITO_ settings to backend/.env." });
  }
  try {
    await check(req, res, () => {});
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message, code: error.code });
    return next(error);
  }
  req.auth = { userId: req.user.id, role: req.user.role, shopId: req.user.shopId };
  return next();
}
