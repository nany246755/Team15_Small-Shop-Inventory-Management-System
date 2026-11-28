import { createTokenVerifier } from '../../../shared/auth/cognito.js';
import { createPool } from '../../../shared/database/pool.js';
import { createSalesApp } from './app.js';

// Fails at startup, not in the middle of a report.
function timezone(name) {
  if (!name) return undefined;
  return new Intl.DateTimeFormat('en', { timeZone: name }) && name;
}

// One app and one connection pool are reused while the Lambda stays warm.
export const createConfiguredApp = (env) => createSalesApp({
  pool: createPool(env.DATABASE_URL),
  timezone: timezone(env.SHOP_TIMEZONE),
  // Inside a Floci Lambda, localhost is the Lambda itself: COGNITO_JWKS_ENDPOINT says where to fetch Floci's keys.
  verifyToken: createTokenVerifier({
    userPoolId: env.COGNITO_USER_POOL_ID,
    clientId: env.COGNITO_CLIENT_ID,
    endpoint: env.COGNITO_ENDPOINT,
    jwksEndpoint: env.COGNITO_JWKS_ENDPOINT,
  }),
});
