# Puts the Sales backend into Floci as two Lambdas: "team15-sales" (the API) and "team15-sales-publisher" (events).
# Run from anywhere:  powershell -ExecutionPolicy Bypass -File backend\lambdas\sales\deploy\deploy-sales-floci.ps1
# Run it again after changing Sales code: it updates the same Lambda.
#
# Needs: Floci running, the AWS CLI, and backend\.env with DATABASE_URL and the 3 COGNITO_ values.
# Never prints the database password.

$ErrorActionPreference = "Stop"

$endpoint = "http://localhost:4566"
$functionName = "team15-sales"
$publisherName = "team15-sales-publisher"
$eventBusName = "team15-sales"
$backend = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
$stage = Join-Path $env:TEMP "team15-sales-lambda"
$zip = Join-Path $env:TEMP "team15-sales-lambda.zip"
$settingsFile = Join-Path $env:TEMP "team15-sales-lambda-env.json"

# Local test keys for Floci only.
$env:AWS_ACCESS_KEY_ID = "test"
$env:AWS_SECRET_ACCESS_KEY = "test"
$env:AWS_DEFAULT_REGION = "us-east-1"
$env:AWS_EC2_METADATA_DISABLED = "true"
$env:AWS_PAGER = ""

# Windows PowerShell treats any AWS CLI message as a crash, so the real exit code is checked instead.
function Invoke-Floci {
    $ErrorActionPreference = "Continue"
    $output = & aws --endpoint-url $endpoint @args 2>&1
    if ($LASTEXITCODE -ne 0) { throw "aws $($args[0]) $($args[1]) failed: $output" }
    return $output
}
function Test-LambdaExists([string]$name) {
    $ErrorActionPreference = "Continue"
    $null = & aws --endpoint-url $endpoint lambda get-function --function-name $name 2>&1
    return $LASTEXITCODE -eq 0
}

# IAM: each Lambda gets its own role with only what it needs ("least privilege").
# Floci does not enforce IAM, but the roles are real and are what AWS would require.
$region = "us-east-1"
$account = "000000000000"
$policyFile = Join-Path $env:TEMP "team15-sales-policy.json"
function Write-Json([object]$value) {
    [System.IO.File]::WriteAllText($policyFile, ($value | ConvertTo-Json -Depth 10 -Compress), [System.Text.UTF8Encoding]::new($false))
    return "file://$policyFile"
}
function Set-LambdaRole([string]$roleName, [string]$functionName, [object[]]$extraRules) {
    $ErrorActionPreference = "Continue"
    $null = & aws --endpoint-url $endpoint iam get-role --role-name $roleName 2>&1
    $exists = $LASTEXITCODE -eq 0
    $ErrorActionPreference = "Stop"
    if (-not $exists) {
        # Only the Lambda service may use this role.
        $trust = @{ Version = "2012-10-17"; Statement = @(@{ Effect = "Allow"; Principal = @{ Service = "lambda.amazonaws.com" }; Action = "sts:AssumeRole" }) }
        Invoke-Floci iam create-role --role-name $roleName --assume-role-policy-document (Write-Json $trust) | Out-Null
    }
    # Every Lambda may write its own logs, and only its own.
    $rules = @(@{
        Sid      = "OwnLogsOnly"
        Effect   = "Allow"
        Action   = @("logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents")
        Resource = "arn:aws:logs:${region}:${account}:log-group:/aws/lambda/${functionName}:*"
    }) + $extraRules
    Invoke-Floci iam put-role-policy --role-name $roleName --policy-name "$roleName-policy" `
        --policy-document (Write-Json @{ Version = "2012-10-17"; Statement = $rules }) | Out-Null
    Remove-Item $policyFile -Force
    Write-Host "IAM role: $roleName"
    return "arn:aws:iam::${account}:role/$roleName"
}

# 1. Read the settings from backend\.env (same values the local server uses).
$dotenv = Join-Path $backend ".env"
if (-not (Test-Path $dotenv)) { throw "backend\.env not found." }
$settings = @{}
foreach ($line in Get-Content $dotenv) {
    if ($line -match '^\s*([A-Z_]+)\s*=(.*)$') { $settings[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'") }
}
foreach ($name in "DATABASE_URL", "COGNITO_USER_POOL_ID", "COGNITO_CLIENT_ID") {
    if (-not $settings[$name]) { throw "$name is missing from backend\.env." }
}

$variables = @{
    DATABASE_URL         = $settings.DATABASE_URL
    COGNITO_USER_POOL_ID = $settings.COGNITO_USER_POOL_ID
    COGNITO_CLIENT_ID    = $settings.COGNITO_CLIENT_ID
    # Tokens say they come from localhost:4566 (what the browser used)...
    COGNITO_ENDPOINT     = $(if ($settings.COGNITO_ENDPOINT) { $settings.COGNITO_ENDPOINT } else { $endpoint })
    # ...but inside the Lambda, localhost is the Lambda itself. Docker's name for this computer reaches Floci.
    COGNITO_JWKS_ENDPOINT = "http://host.docker.internal:4566"
    NODE_ENV             = "production"
}
if ($settings.SHOP_TIMEZONE) { $variables.SHOP_TIMEZONE = $settings.SHOP_TIMEZONE }

# 2. Package: the Sales code, the shared code it imports, and only the packages it needs to run.
Write-Host "Packaging Sales..." -ForegroundColor Cyan
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $stage "lambdas") | Out-Null
Copy-Item (Join-Path $backend "package.json"), (Join-Path $backend "package-lock.json") -Destination $stage
Copy-Item (Join-Path $backend "shared") -Destination $stage -Recurse
Copy-Item (Join-Path $backend "lambdas\sales") -Destination (Join-Path $stage "lambdas") -Recurse
Remove-Item (Join-Path $stage "lambdas\sales\deploy") -Recurse -Force

Push-Location $stage
try {
    npm ci --omit=dev --no-audit --no-fund --loglevel=error
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed." }
    if (Test-Path $zip) { Remove-Item $zip -Force }
    # Windows' own tar makes a real .zip with forward slashes, which Lambda (Linux) needs.
    & "$env:SystemRoot\System32\tar.exe" -a -cf $zip .
    if ($LASTEXITCODE -ne 0) { throw "Could not create the zip." }
}
finally { Pop-Location }
Write-Host ("Zip ready: {0:N1} MB" -f ((Get-Item $zip).Length / 1MB))

# 3. Create each Lambda, or update it if it already exists. Both use the same zip:
#    team15-sales            the API (behind API Gateway)
#    team15-sales-publisher  sends Sales events to EventBridge once a minute
function Publish-Lambda([string]$name, [string]$handler, [string]$roleArn, [hashtable]$vars) {
    [System.IO.File]::WriteAllText($settingsFile, (@{ Variables = $vars } | ConvertTo-Json -Depth 5), [System.Text.UTF8Encoding]::new($false))
    try {
        if (Test-LambdaExists $name) {
            Write-Host "Updating $name..." -ForegroundColor Cyan
            Invoke-Floci lambda update-function-code --function-name $name --zip-file "fileb://$zip" --query LastUpdateStatus --output text | Out-Null
            Invoke-Floci lambda wait function-updated --function-name $name | Out-Null
            Invoke-Floci lambda update-function-configuration --function-name $name --handler $handler --role $roleArn --environment "file://$settingsFile" --query LastUpdateStatus --output text | Out-Null
        }
        else {
            Write-Host "Creating $name..." -ForegroundColor Cyan
            Invoke-Floci lambda create-function `
                --function-name $name `
                --runtime nodejs22.x `
                --role $roleArn `
                --handler $handler `
                --zip-file "fileb://$zip" `
                --timeout 30 `
                --memory-size 256 `
                --environment "file://$settingsFile" `
                --query State --output text | Out-Null
        }
        Invoke-Floci lambda wait function-active-v2 --function-name $name | Out-Null
    }
    finally {
        # The settings file holds the database password: never leave it behind.
        if (Test-Path $settingsFile) { Remove-Item $settingsFile -Force }
    }
}

# The API reaches Neon and Cognito over the normal internet, so it needs no other AWS permission.
$apiRole = Set-LambdaRole "team15-sales-role" $functionName @()
# The publisher may also send events, but only to the Sales bus.
$publisherRole = Set-LambdaRole "team15-sales-publisher-role" $publisherName @(@{
    Sid      = "SendToSalesBusOnly"
    Effect   = "Allow"
    Action   = "events:PutEvents"
    Resource = "arn:aws:events:${region}:${account}:event-bus/$eventBusName"
})

Publish-Lambda $functionName "lambdas/sales/handler/index.handler" $apiRole $variables
Publish-Lambda $publisherName "lambdas/sales/events/handler.handler" $publisherRole @{
    DATABASE_URL         = $settings.DATABASE_URL
    SALES_EVENT_BUS_NAME = $eventBusName
    # Inside the Lambda, Floci is reached through Docker's name for this computer.
    EVENTBRIDGE_ENDPOINT = "http://host.docker.internal:4566"
    NODE_ENV             = "production"
}

Write-Host "Sales Lambdas '$functionName' and '$publisherName' are ready in Floci." -ForegroundColor Green
Write-Host "Next (only once): setup-sales-gateway.ps1, then setup-sales-events.ps1 (same folder)."
