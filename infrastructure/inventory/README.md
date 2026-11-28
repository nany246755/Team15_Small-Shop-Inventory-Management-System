# Team15 Inventory deployment kit — based on 28 Nov ZIP snapshot

Contains the scripts to package integrated Inventory code, deploy HTTP and scheduled-scan Lambdas, configure API Gateway, and wire EventBridge to a real scheduled replenishment scan.

## Prerequisites
- Finish merging; commit/backup your current work.
- Docker Desktop running and existing Floci container running (`docker ps`). Do not delete it.
- Floci memory-mode is not persistent; fix persistence before final submission. Moving to persistent does not preserve in-memory AWS resources.
- AWS CLI, Node >=22, npm, PowerShell, tar installed.
- `backend/.env` must have DATABASE_URL, COGNITO_USER_POOL_ID, COGNITO_CLIENT_ID. Never commit it. Password should be rotated if exposed.
- Apply the accompanying auth/JWKS patch, if it applies cleanly; review your current source first.
- Verify production Inventory API blocks unauthenticated routes (401/403); the old production 503 gate needs to be replaced by real Cognito auth, never disabled without protection.
- Your project root must contain `backend`, `frontend`, and `infrastructure`.

## Install this kit
Copy the kit folders into your project, preserving their relative paths. It adds a new scheduled Lambda handler and new scripts; it does not replace your teammates' files.

## Deploy (from project root)
```
powershell -ExecutionPolicy Bypass -File infrastructure\inventory\package-integrated.ps1
powershell -ExecutionPolicy Bypass -File infrastructure\inventory\deploy-functions.ps1
powershell -ExecutionPolicy Bypass -File infrastructure\inventory\setup-api-gateway.ps1
powershell -ExecutionPolicy Bypass -File infrastructure\inventory\setup-eventbridge.ps1
```

## Test
1. API Gateway URL printed by setup: GET `/health` must return status 200 with module inventory.
2. With production auth enabled, unauthenticated inventory GET or POST should return 401.
3. Invoke scan function manually with EventBridge Scheduled Event JSON as a smoke test; then allow five minutes for EventBridge to invoke it autonomously.
4. In Neon (DEMO/TEST branch, not the shared production data), inspect:
```
SELECT operation, created_at, metadata->>'flaggedProducts' AS flagged
FROM audit_log
WHERE operation='REPLENISHMENT_SCAN_COMPLETED'
ORDER BY created_at DESC LIMIT 5;
```
5. Verify Lambda logs for both functions and API Gateway integration. A direct Lambda invocation does NOT prove EventBridge delivery; verify the automatic scan after the scheduled interval.

## Notes
- EventBridge is a genuine background replenishment scan: it calls the warehouse's actual demand/stock calculation and records results in the `audit_log`, not placeholder data.
- The five-minute interval is for demonstration; adjust to `rate(1 day)` or disable the rule after testing to avoid noisy audit rows.
- `COGNITO_ENDPOINT` is the *issuer* in the token (`http://localhost:4566`), but `COGNITO_JWKS_ENDPOINT` is the network-reachable Floci hostname inside the Lambda Docker container (`http://host.docker.internal:4566`). This requires the companion auth/JWKS patch; verify real tokens on your setup.
- The current snapshot's packaging and `NODE_ENV=production` gate were not deployment-ready as-is.
