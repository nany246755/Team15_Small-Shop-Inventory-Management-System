$ErrorActionPreference = 'Stop'
$env:AWS_ACCESS_KEY_ID = 'test'
$env:AWS_SECRET_ACCESS_KEY = 'test'
$env:AWS_DEFAULT_REGION = 'us-east-1'
$env:AWS_EC2_METADATA_DISABLED = 'true'
$env:AWS_PAGER = ''
$endpoint = 'http://localhost:4566'
$apiName = 'team15-inventory-api'
$fn = 'team15-inventory-local'
$region = 'us-east-1'
$account = '000000000000'

$apiId = & aws --endpoint-url $endpoint apigateway get-rest-apis --query "items[?name=='$apiName'].id | [0]" --output text
if ($LASTEXITCODE -ne 0) { throw 'Could not list API Gateways' }
if (-not $apiId -or $apiId -eq 'None') {
  $apiId = & aws --endpoint-url $endpoint apigateway create-rest-api --name $apiName --query 'id' --output text
  if ($LASTEXITCODE -ne 0) { throw 'Could not create API Gateway' }
}
$resources = & aws --endpoint-url $endpoint apigateway get-resources --rest-api-id $apiId --output json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Could not list API resources' }
$proxy = $resources.items | Where-Object { $_.pathPart -eq '{proxy+}' } | Select-Object -First 1
if (-not $proxy) {
  $rootId = ($resources.items | Where-Object { $_.path -eq '/' } | Select-Object -First 1).id
  if (-not $rootId) { throw 'API root resource missing' }
  $proxyId = & aws --endpoint-url $endpoint apigateway create-resource --rest-api-id $apiId --parent-id $rootId --path-part '{proxy+}' --query id --output text
  if ($LASTEXITCODE -ne 0) { throw 'Could not create proxy resource' }
} else { $proxyId = $proxy.id }

$fnArn = "arn:aws:lambda:${region}:${account}:function:${fn}"
$integrationUri = "arn:aws:apigateway:${region}:lambda:path/2015-03-31/functions/${fnArn}/invocations"
foreach ($method in @('GET','POST','PATCH')) {
  $oldPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $existing = & aws --endpoint-url $endpoint apigateway get-method --rest-api-id $apiId --resource-id $proxyId --http-method $method --query 'httpMethod' --output text 2>$null
    $found = ($LASTEXITCODE -eq 0)
  } finally { $ErrorActionPreference = $oldPreference }
  if (-not $found) {
    & aws --endpoint-url $endpoint apigateway put-method --rest-api-id $apiId --resource-id $proxyId --http-method $method --authorization-type NONE --no-cli-pager | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not create $method method" }
  }
  & aws --endpoint-url $endpoint apigateway put-integration --rest-api-id $apiId --resource-id $proxyId --http-method $method --type AWS_PROXY --integration-http-method POST --uri $integrationUri --no-cli-pager | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Could not integrate $method" }
}
$statement = "team15-inventory-api-$apiId"
$oldPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try { $existingPolicy = & aws --endpoint-url $endpoint lambda get-policy --function-name $fn --query 'Policy' --output text 2>$null }
finally { $ErrorActionPreference = $oldPreference }
if ($existingPolicy -notmatch [regex]::Escape($statement)) {
  & aws --endpoint-url $endpoint lambda add-permission --function-name $fn --statement-id $statement --action lambda:InvokeFunction --principal apigateway.amazonaws.com --source-arn "arn:aws:execute-api:${region}:${account}:${apiId}/*/*/*" --no-cli-pager | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not grant API Gateway permission' }
}
& aws --endpoint-url $endpoint apigateway create-deployment --rest-api-id $apiId --stage-name dev --no-cli-pager | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not deploy API stage' }
Write-Host "API Gateway ready: $endpoint/restapis/$apiId/dev/_user_request_" -ForegroundColor Green
Write-Host "Health: $endpoint/restapis/$apiId/dev/_user_request_/health"
