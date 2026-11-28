# Connects the Sales Lambda to the team's API Gateway in Floci ("team15-api"), creating it if needed.
# Run after deploy-sales-floci.ps1:  powershell -ExecutionPolicy Bypass -File backend\lambdas\sales\deploy\setup-sales-gateway.ps1
# Safe to run again: it reuses what already exists.
#
# Paths sent to Sales:  /api/sales, /api/sales/*, /api/dashboard/*
# Nany and Zeinab can add /api/products/* and /api/inventory/* to the same API the same way.

$ErrorActionPreference = "Stop"

$endpoint = "http://localhost:4566"
$apiName = "team15-api"
$stageName = "dev"
$functionName = "team15-sales"
$region = "us-east-1"
$account = "000000000000"

$env:AWS_ACCESS_KEY_ID = "test"
$env:AWS_SECRET_ACCESS_KEY = "test"
$env:AWS_DEFAULT_REGION = "us-east-1"
$env:AWS_EC2_METADATA_DISABLED = "true"
$env:AWS_PAGER = ""

function Invoke-Floci {
    $ErrorActionPreference = "Continue"
    $output = & aws --endpoint-url $endpoint @args 2>&1
    if ($LASTEXITCODE -ne 0) { throw "aws $($args[0]) $($args[1]) failed: $output" }
    return $output
}

# 1. Find or create the shared API.
$apiId = Invoke-Floci apigateway get-rest-apis --query "items[?name=='$apiName'].id | [0]" --output text
if (-not $apiId -or $apiId -eq "None") {
    Write-Host "Creating API '$apiName'..." -ForegroundColor Cyan
    $apiId = Invoke-Floci apigateway create-rest-api --name $apiName --query id --output text
}
Write-Host "API ID: $apiId"

# 2. Make sure each path exists (e.g. /api, then /api/sales, then /api/sales/{proxy+}).
function Get-PathId([string]$path) {
    $resources = (Invoke-Floci apigateway get-resources --rest-api-id $apiId --output json) -join "`n" | ConvertFrom-Json
    $found = $resources.items | Where-Object { $_.path -eq $path } | Select-Object -First 1
    if ($found) { return $found.id }
    $parentPath = $path.Substring(0, $path.LastIndexOf('/'))
    if (-not $parentPath) { $parentPath = "/" }
    $parentId = Get-PathId $parentPath
    $part = $path.Substring($path.LastIndexOf('/') + 1)
    return Invoke-Floci apigateway create-resource --rest-api-id $apiId --parent-id $parentId --path-part $part --query id --output text
}

# 3. Send every method on these paths to the Sales Lambda. Express inside the Lambda does the routing.
$lambdaArn = "arn:aws:lambda:${region}:${account}:function:${functionName}"
$integrationUri = "arn:aws:apigateway:${region}:lambda:path/2015-03-31/functions/${lambdaArn}/invocations"
foreach ($path in "/api/sales", "/api/sales/{proxy+}", "/api/dashboard/{proxy+}") {
    $resourceId = Get-PathId $path
    Write-Host "Connecting $path -> $functionName"
    Invoke-Floci apigateway put-method --rest-api-id $apiId --resource-id $resourceId --http-method ANY --authorization-type NONE | Out-Null
    Invoke-Floci apigateway put-integration --rest-api-id $apiId --resource-id $resourceId --http-method ANY `
        --type AWS_PROXY --integration-http-method POST --uri $integrationUri | Out-Null
}

# 4. Allow this API to call the Lambda (only once).
$statementId = "team15-api-$apiId"
try {
    Invoke-Floci lambda add-permission --function-name $functionName --statement-id $statementId `
        --action lambda:InvokeFunction --principal apigateway.amazonaws.com `
        --source-arn "arn:aws:execute-api:${region}:${account}:${apiId}/*/*/*" | Out-Null
}
catch {
    if ("$_" -notmatch "ResourceConflict|already exists") { throw }
}

# 5. Publish the changes to the "dev" stage.
Invoke-Floci apigateway create-deployment --rest-api-id $apiId --stage-name $stageName | Out-Null

$baseUrl = "$endpoint/restapis/$apiId/$stageName/_user_request_"
Write-Host ""
Write-Host "Sales is live behind API Gateway." -ForegroundColor Green
Write-Host "Base URL: $baseUrl"
Write-Host ""
Write-Host "To use it from the frontend, put this line in frontend\.env.local and restart 'npm run dev':"
Write-Host "API_PROXY_TARGET=$baseUrl"
