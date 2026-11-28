# Deploy Sales to Floci (Lambda + API Gateway + EventBridge)

Runs the Sales backend the way AWS would:

- **browser → API Gateway → Lambda `team15-sales` → Neon**
- **every minute: Lambda `team15-sales-publisher` → Neon `outbox_events` → EventBridge bus `team15-sales`**

Everything stays on your own laptop inside Floci; each laptop has its own copy.

## Before you start

- Floci is running (`docker start floci`) and the AWS CLI is installed.
- `backend\.env` has `DATABASE_URL`, `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `COGNITO_ENDPOINT=http://localhost:4566`
  (the same file the local server uses).

## Steps (from the project folder)

1. Put Sales into Lambda (run again after every Sales code change):

   ```powershell
   powershell -ExecutionPolicy Bypass -File backend\lambdas\sales\deploy\deploy-sales-floci.ps1
   ```

2. Connect it to API Gateway (only once; safe to repeat):

   ```powershell
   powershell -ExecutionPolicy Bypass -File backend\lambdas\sales\deploy\setup-sales-gateway.ps1
   ```

   It prints a **Base URL** like `http://localhost:4566/restapis/<id>/dev/_user_request_`.

3. Make the frontend use the gateway instead of port 4001. In `frontend\.env.local`:

   ```
   API_PROXY_TARGET=http://localhost:4566/restapis/<id>/dev/_user_request_
   ```

   Restart `npm --prefix frontend run dev`. The Sales terminal (`dev:sales`) is no longer needed.

To go back to the local server, empty `API_PROXY_TARGET` (or set it to `http://127.0.0.1:4001`) and restart the frontend.

4. Connect Sales events to EventBridge (only once; safe to repeat):

   ```powershell
   powershell -ExecutionPolicy Bypass -File backend\lambdas\sales\deploy\setup-sales-events.ps1
   ```

   About a minute after a sale or return, see the events it sent (the first line gives this
   terminal Floci's test keys and region; without it the AWS CLI says "You must specify a region"):

   ```powershell
   $env:AWS_ACCESS_KEY_ID="test"; $env:AWS_SECRET_ACCESS_KEY="test"; $env:AWS_DEFAULT_REGION="us-east-1"
   aws --endpoint-url http://localhost:4566 sqs receive-message --queue-url http://localhost:4566/000000000000/team15-sales-events --max-number-of-messages 10 --query "Messages[].Body"
   ```

## What the scripts do

| Script | Does |
|---|---|
| `deploy-sales-floci.ps1` | Creates the IAM roles, zips `lambdas/sales` + `shared` + only the runtime packages, then creates or updates both Lambdas (`team15-sales` and `team15-sales-publisher`) with the settings from `backend\.env`. The password is never printed and the temporary settings file is deleted. |
| `setup-sales-gateway.ps1` | Finds or creates the API `team15-api` and sends `/api/sales`, `/api/sales/*` and `/api/dashboard/*` to the Lambda. |
| `setup-sales-events.ps1` | Creates the bus `team15-sales`, a schedule that runs the publisher every minute, and a rule that copies every Sales event into the queue `team15-sales-events` so you can see them. |

## IAM roles (least privilege)

Each Lambda has its own role, and only the Lambda service may use it:

| Role | Lambda | Allowed |
|---|---|---|
| `team15-sales-role` | `team15-sales` | Write its own logs only. It reaches Neon and Cognito over the normal internet, so it needs no other AWS permission. |
| `team15-sales-publisher-role` | `team15-sales-publisher` | Write its own logs, and `events:PutEvents` **only** on the `team15-sales` bus. |

Floci does not enforce IAM, but these are the roles real AWS would require. IAM is only for AWS permissions;
app roles (Owner, Cashier, Product Manager) stay in Neon.

## How the events work (outbox pattern)

1. A sale or return saves its row **and** an `outbox_events` row in the same transaction, so an event exists only if the sale does.
2. Every minute the publisher takes up to 10 waiting **Sales** events (`SaleCompleted`, `ReturnRequested`, `ReturnProcessed`, `ReturnRejected`), sends them to the bus with Source `team15.sales`, and marks them `published_at`.
3. If EventBridge is down, the event waits (5 s, 10 s, 20 s … up to 5 min) and is tried again. Products and Inventory events are never touched: they have their own publishers.
4. Whoever listens must ignore an `eventId` already handled (table `processed_events`), because a crash right after sending can send an event twice.

`COGNITO_JWKS_ENDPOINT=http://host.docker.internal:4566` is set on the Lambda automatically: inside a Lambda,
`localhost` is the Lambda itself, so it fetches Floci's login keys through Docker's name for your computer.

## Quick check

```powershell
curl.exe -s http://localhost:4566/restapis/<id>/dev/_user_request_/api/sales
```

`{"error":{"code":"UNAUTHENTICATED",...}}` means it works (no login was sent).

## For teammates

Products and Inventory can join the same API: add `/api/products/{proxy+}` (or `/api/inventory/{proxy+}`)
to `team15-api` pointing at your Lambda, the same way `setup-sales-gateway.ps1` does.
