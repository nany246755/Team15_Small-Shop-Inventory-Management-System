# Sales service: testing, results and limitations

Owner: Andro (Sales, POS and Reports; also Login with Cognito).
Results below are from 28 November 2026, on the code in this repository.

## How the Sales service was tested

I tested Sales at three levels:

1. Backend tests: 135 automated tests that call the real Express app over HTTP, against a real PostgreSQL 16 database in Docker (`team15_test`, port 55432). The schema comes from the same migration files as Neon, so the SQL that runs in the tests is the SQL that runs in production. The test database is wiped before each run. Neon is never touched by the tests.
2. Frontend tests: 54 automated tests for the page logic (basket, time labels, return steps, report charts, Owner dashboard labels, API client, login).
3. Integration and deployment tests: done by hand on Floci, through the real frontend, API Gateway, both Lambdas, EventBridge and Neon.

Commands:

```powershell
npm --prefix backend run testdb:start
npm --prefix backend test
npm --prefix frontend test
```

## Backend results (135 passed, 0 failed)

| Test file | What it checks | Passed |
|---|---|---|
| `reservations.test.mjs` | 10-minute stock holds: one short item rejects the whole basket, retries return the first hold, overdue holds stop blocking stock, two cashiers fighting for the last item (only one wins), 30 requests for 5 items (exactly 5 succeed), no deadlock when two baskets lock products in opposite order | 18 |
| `checkout.test.mjs` | A sale lowers stock in the shop and company tables and writes the movement, audit and outbox rows in one transaction; the same checkout sent 10 times at once makes one sale; a changed price stops the sale until the cashier accepts it; 40 requests for 10 items sells exactly 10 and stock ends at zero | 19 |
| `returns.test.mjs` | Return requests: waiting, approved and processed returns together never exceed what was sold; 10 requests at once for 3 items, exactly 3 succeed; only the original shop can accept a return; bad requests are refused with a clear code | 18 |
| `returnDecisions.test.mjs` | Owner approval: good items go back on the shelf with a recalculated average cost, damaged and expired items go to `damaged_stock` and never back to sale; rejecting changes no stock; only the Owner can decide | 6 |
| `salesHistory.test.mjs` | Cashiers see only their shop, the Owner sees all shops; search by receipt, reference, name and SKU; date filters (from included, to excluded); paging never repeats or skips a sale | 15 |
| `reports.test.mjs` | Profit uses the price and cost saved at the moment of sale; costs with 4 decimals add up exactly; a return in a later month lowers that month, not the original one; months follow the Cairo timezone; the CSV cannot run spreadsheet formulas; only the Owner can open reports | 17 |
| `ownerDashboard.test.mjs` | Owner dashboard: today counts only today in Cairo, after returns, never unfinished sales; 7 and 30 days include every shop; chart slices add up to the total; a shop filter changes totals and chart; low stock follows the reorder point; recent activity is newest first and never sends audit metadata; only the Owner can open it | 7 |
| `productList.test.mjs` | Checkout product list: available stock = on hand minus live holds; exact barcode scan; each cashier sees their own shop only | 6 |
| `salesDashboard.test.mjs` | Cashier dashboard numbers for today, recent sales, stock alerts and active holds; never sends cost or profit | 7 |
| `salesPublisher.test.mjs` | EventBridge publisher: sends only Sales events and leaves Products events alone; never sends an event twice; when EventBridge is down the event waits and is retried; two publishers at once never take the same event | 6 |
| `tokenVerifier.test.mjs` | Cognito token check for Floci: wrong issuer, wrong app client, ID token instead of access token and expired tokens are refused | 4 |
| `linkCognitoUsers.test.mjs` | The script that links Floci users to `app_users`: preview first, writes only with `--apply`, refuses a non-local endpoint | 5 |
| `lambda.test.mjs` | The Lambda entry point turns an API Gateway event into the Express request and back | 3 |
| `inventoryTransferSignIn.test.mjs`, `fixStockTotals.test.mjs` | Helpers I added for the shared stock tables (sign-in on Inventory transfers, stock totals repair script) | 4 |

Every error case returns a JSON body with a code, a message and a request ID, for example `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 INSUFFICIENT_STOCK`, `409 PRICE_CHANGED`, `409 RESERVATION_EXPIRED`. The tests check both the status number and the code.

## Frontend results (53 passed, 1 failed)

| Test file | What it checks | Passed |
|---|---|---|
| `basket.test.mjs` | Checkout basket: add, remove, quantity limits, totals in cents, reprice after a price change | 10 |
| `salesApi.test.mjs` | The Sales API client: paging through history, mapping backend fields, CSV download without the Excel byte-order mark | 9 |
| `cashierDashboard.test.mjs` | Greeting, shop-time labels, hold countdown, stock status | 4 |
| `salesHistory.test.mjs` | Date presets across a month boundary, day grouping, return labels | 4 |
| `returns.test.mjs` | Return form steps and what can still be returned | 3 |
| `reports.test.mjs` | Period labels in Cairo time, chart scale and sorting | 2 |
| `ownerDashboard.test.mjs` | Owner dashboard chart labels per period, activity wording and times, leading shop, the API call | 4 |
| `transferApi.test.mjs`, `productPicture.test.mjs` | Transfer actions and product pictures (shared helpers) | 6 |
| `authService.test.mjs` | Login, token refresh and role home pages | 11 of 12 |

The one failure is in `authService.test.mjs` line 153. A check added in the Products release on 28 November expects that the Owner cannot open the Product Manager dashboard, but `roleHome.js` still allows it. The Products owner needs to decide which one is correct. It does not affect any Sales page.

## Integration and deployment tests on Floci

These were done by hand with the full system running: frontend (Vite), API Gateway `team15-api`, Lambdas `team15-sales` and `team15-sales-publisher`, Cognito, EventBridge, SQS and the Neon development branch. The local Sales server on port 4001 was stopped first, so every Sales request had to go through the Lambda.

| Test | Result |
|---|---|
| Request with no token through API Gateway | `401 UNAUTHENTICATED` from the Lambda |
| Request with a fake token | `401` |
| Real Floci token for a user not linked in Neon (throwaway user, deleted afterwards) | `403 FORBIDDEN`: the Lambda verified the token with Floci's keys and read Neon |
| Signed in as `cashier.andro`, completed a sale on the Checkout page | `201 Created`; the response carried `X-Amz-Apigw-Id` (API Gateway) and `X-Request-Id` (Sales code inside the Lambda) |
| Stock after a sale of 5 Notebook, 5 Shampoo, 2 Soap | MAIN shop stock, company stock and `stock_movements` all updated; the reconciliation view showed 0 mismatches |
| Return of 2 Notebook approved as `owner.andro` | Stock went back up by 2; Sales History showed "5 bought, 2 returned" |
| Publisher run by the EventBridge schedule | 5 waiting events in Neon sent on the first try (`claimed 5, published 5, retry 0`); all marked `published_at` |
| New sale, return request and rejection | Each appeared in the `team15-sales-events` queue about a minute later with Source `team15.sales` and its own `eventId` |
| IAM policy simulator on both roles | Publisher may send only to the `team15-sales` bus; sending to another bus, the API role sending events, writing another Lambda's logs and deleting a Lambda are all denied |

## Limitations

- The automated backend tests use a local PostgreSQL copy of the schema, not Neon. The Neon checks were done by hand, and the replays against Neon were rolled back.
- There are no automated browser tests. The pages were checked by hand in Chrome.
- Floci does not enforce IAM. The roles are created, attached and proven correct with the policy simulator, but Floci would not block an action they deny.
- Floci does not deliver EventBridge events into CloudWatch Logs, so a queue (`team15-sales-events`) holds the copy used to see the events.
- Nothing consumes the Sales events yet. Delivering them to Products or Inventory is a rule those services add on the `team15-sales` bus.
- Each laptop runs its own Floci, so each student has a separate Cognito pool and gateway. Only Neon is shared.
- The first request after a few idle minutes takes about 2 to 3 seconds while Floci starts the Lambda container.
- Load was tested only through the concurrency tests (up to 40 requests at once), not with a load-testing tool.
- Gross profit on the Owner dashboard and in Profit Reports shows a 100% margin on Neon today, because the saved product costs there are 0.00. The calculation is tested with real costs; the data needs real purchase costs from Inventory.
