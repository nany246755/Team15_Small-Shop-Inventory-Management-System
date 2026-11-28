# Depends on backend/.env having DATABASE_URL, COGNITO_USER_POOL_ID and COGNITO_CLIENT_ID.
# Uses Floci dummy credentials only. Does not print credentials or environment.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$zip = Join-Path $root 'backend\lambdas\inventory\team15-inventory-integrated.zip'
$envFile = Join-Path $root 'backend\.env'
if (-not (Test-Path $zip)) { throw 'ZIP missing: run package-integrated.ps1 first' }
if (-not (Test-Path $envFile)) { throw 'Missing backend/.env; do not put secrets in source code' }

$values = @{}
foreach ($line in Get-Content $envFile) {
  if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
    $v = $Matches[2].Trim()
    if ($v.Length -ge 2 -and (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'")))) { $v = $v.Substring(1,$v.Length-2) }
    $values[$Matches[1]] = $v
  }
}
foreach ($key in @('DATABASE_URL','COGNITO_USER_POOL_ID','COGNITO_CLIENT_ID')) {
  if (-not $values[$key]) { throw "Add $key to backend/.env before deployment (do not paste it in chat)." }
}

$env:AWS_ACCESS_KEY_ID = 'test'
$env:AWS_SECRET_ACCESS_KEY = 'test'
$env:AWS_DEFAULT_REGION = 'us-east-1'
$env:AWS_EC2_METADATA_DISABLED = 'true'
$env:AWS_PAGER = ''
$endpoint = 'http://localhost:4566'
$role = 'arn:aws:iam::000000000000:role/lambda-role'
$envConfig = Join-Path $env:TEMP ('team15-lambda-env-' + [guid]::NewGuid().ToString('N') + '.json')

function Save-Env([hashtable]$variables) {
  $json = @{ Variables = $variables } | ConvertTo-Json -Depth 5
  [System.IO.File]::WriteAllText($envConfig,$json,[System.Text.UTF8Encoding]::new($false))
}
function Deploy-Lambda([string]$name,[string]$handler) {
  $existing = & aws --endpoint-url $endpoint lambda list-functions --query "Functions[?FunctionName=='$name'].FunctionName | [0]" --output text
  if ($LASTEXITCODE -ne 0) { throw 'Could not reach Floci Lambda service' }
  if ($existing -eq $name) {
    & aws --endpoint-url $endpoint lambda update-function-code --function-name $name --zip-file "fileb://$zip" --query '{FunctionName:FunctionName,LastUpdateStatus:LastUpdateStatus}' --output json --no-cli-pager
    if ($LASTEXITCODE -ne 0) { throw "Failed to update $name code" }
    & aws --endpoint-url $endpoint lambda update-function-configuration --function-name $name --runtime nodejs24.x --handler $handler --timeout 40 --environment "file://$envConfig" --query '{FunctionName:FunctionName,Handler:Handler}' --output json --no-cli-pager
    if ($LASTEXITCODE -ne 0) { throw "Failed to update $name configuration" }
  } else {
    & aws --endpoint-url $endpoint lambda create-function --function-name $name --runtime nodejs24.x --role $role --handler $handler --zip-file "fileb://$zip" --timeout 40 --memory-size 256 --environment "file://$envConfig" --query '{FunctionName:FunctionName,Handler:Handler,State:State}' --output json --no-cli-pager
    if ($LASTEXITCODE -ne 0) { throw "Failed to create $name" }
  }
}
try {
  # The issuer must match the URL embedded in Floci Cognito tokens (localhost:4566).
  # JWKS HTTP requests made INSIDE Docker must use a Docker-reachable hostname.
  Save-Env @{
    DATABASE_URL = $values['DATABASE_URL']
    NODE_ENV = 'production'
    COGNITO_USER_POOL_ID = $values['COGNITO_USER_POOL_ID']
    COGNITO_CLIENT_ID = $values['COGNITO_CLIENT_ID']
    COGNITO_ENDPOINT = 'http://localhost:4566'
    COGNITO_JWKS_ENDPOINT = 'http://host.docker.internal:4566'
  }
  Deploy-Lambda 'team15-inventory-local' 'lambdas/inventory/lambda-entry.handler'
  Save-Env @{ DATABASE_URL = $values['DATABASE_URL']; NODE_ENV = 'production' }
  Deploy-Lambda 'team15-inventory-reorder-scan' 'lambdas/inventory/reorder-scan-handler.handler'
  Write-Host 'Both Inventory functions deployed. Verify their logs and API before marking this complete.' -ForegroundColor Green
} finally {
  Remove-Item $envConfig -Force -ErrorAction SilentlyContinue
}
