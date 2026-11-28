# Team15 Dashboard Integration — Stage 1: Products Lambda (Nany)

This is a small, **product-only patch** for the current Team15_ShopInventory project. It preserves all existing Product Catalogue, Pricing, Bulk Repricing, and Safe Deletion functionality and **does not touch the Inventory or Sales Lambdas**. Do not install the earlier, full three-Lambda dashboard package at this stage.

## Endpoints

- `GET /api/dashboard/products/summary` requires the `PRODUCT_MANAGER` role.
- `GET /api/dashboard/products/owner-approvals` requires the `OWNER` role.

Both endpoints are read-only. The Products Lambda (`localhost:3001`) verifies the Cognito access token and checks the active user's role in `app_users`. They use the existing database schema.

| Response field | Business meaning | Scope |
|---|---|---|
| `catalogue.activeProducts` | Active products in Neon | Company-wide |
| `catalogue.categories` | Distinct categories of active products | Company-wide |
| `catalogue.unpricedProducts` | Active products with `selling_price = 0` | Company-wide |
| `priceTasks` | The manager's draft and submitted repricing proposals, plus unpriced products | Manager's own proposals |
| `approvalCount` | Submitted repricing batches pending Owner decision | **Owner response only** |
| `approvals` | Recent submitted batches with reasons, counts, requester | **Owner response only** |

The endpoint does not calculate stock availability, purchase orders, sales revenue, gross profit, or branch performance. Those are owned by Inventory (Zeinab) and Sales (Andro), which we will integrate separately. No dashboard endpoint applies or approves a price change.

## How to install into your current project

1. Make a Git commit or backup of your current working changes.
2. Extract `Team15_Product_Dashboard_Stage1.zip` into the **repository root** (containing `backend`, `frontend`, `database`, `tests`). Merge matching files. The only existing files this package updates are:
   - `backend/lambdas/products/app.js`: adds a route import and one `app.use()` line; all existing routes are preserved.
   - `frontend/vite.config.js`: adds one proxy for `/api/dashboard/products` to port 3001; other routes stay unchanged.
3. The new product dashboard files live under the existing `products/controllers`, `products/services`, `products/repositories`, and `products/routes`. A small shared read-only transaction helper lives in `backend/shared/dashboard`.
4. Leave `backend/lambdas/inventory` and `backend/lambdas/sales` exactly as they are. We will coordinate their endpoints with their owners later.

## Test locally

From the repository root:

```powershell
node --test tests/dashboards/productDashboardBackend.test.mjs
node --test tests/products/*.test.mjs tests/dashboards/*.test.mjs
```

Start your existing Products Lambda as before:

```powershell
cd backend
npm run dev:products
```

Send a GET request with a valid Cognito access token in the `Authorization: Bearer <token>` header. Use an active `app_users` account with the corresponding role for each URL.

- Product Manager: `http://localhost:3001/api/dashboard/products/summary`
- Owner: `http://localhost:3001/api/dashboard/products/owner-approvals`

Expected results:

- **200** with the dashboard data for the authorized role.
- **401** without a valid access token.
- **403** for an account without the required active role.
- **503** if Cognito setup, role lookup, or Neon database access is unavailable.

An access token from Cognito is required even for read-only dashboard data. We do **not** add a temporary public bypass while the login teammate is working.

## Frontend stage boundary

`frontend/src/services/productDashboardApi.js` provides `summary(signal)` for the Product Manager dashboard and `ownerApprovals(signal)` for the Owner dashboard. Both obtain a fresh access token through the pricing API helper and use the Vite Products Lambda proxy.

The dashboard pages are restricted to their respective roles. The sales, stock, and purchasing widgets still display labeled sample data.

## Files included in this ZIP

- `backend/lambdas/products/app.js`
- `backend/lambdas/products/controllers/productDashboardController.js`
- `backend/lambdas/products/services/productDashboardService.js`
- `backend/lambdas/products/repositories/productDashboardRepository.js`
- `backend/lambdas/products/routes/productDashboardRoutes.js`
- `backend/shared/dashboard/dashboardHttp.js`
- `frontend/src/services/productDashboardApi.js`
- `frontend/vite.config.js`
- `tests/dashboards/productDashboardBackend.test.mjs`
- This guide and the Postman collection.

Offline tests do **not** execute SQL against your Neon instance or verify a real JWT. Complete the Postman checks after Cognito is configured.
