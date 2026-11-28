# A scheduled, meaningful inventory replenishment scan. Every 5 min during demo.
$ErrorActionPreference = 'Stop'
$env:AWS_ACCESS_KEY_ID = 'test'
$env:AWS_SECRET_ACCESS_KEY = 'test'
$env:AWS_DEFAULT_REGION = 'us-east-1'
$env:AWS_EC2_METADATA_DISABLED = 'true'
$env:AWS_PAGER = ''
$endpoint = 'http://localhost:4566'
$rule = 'team15-inventory-reorder-scan'
$fn = 'team15-inventory-reorder-scan'
$fnArn = "arn:aws:lambda:us-east-1:000000000000:function:$fn"
$ruleArn = & aws --endpoint-url $endpoint events put-rule --name $rule --schedule-expression 'rate(5 minutes)' --state ENABLED --query RuleArn --output text
if ($LASTEXITCODE -ne 0 -or -not $ruleArn) { throw 'Could not create EventBridge rule' }

$statement = 'team15-inventory-reorder-scan-rule'
$oldPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try { $policy = & aws --endpoint-url $endpoint lambda get-policy --function-name $fn --query 'Policy' --output text 2>$null }
finally { $ErrorActionPreference = $oldPreference }
if ($policy -notmatch [regex]::Escape($statement)) {
  & aws --endpoint-url $endpoint lambda add-permission --function-name $fn --statement-id $statement --action lambda:InvokeFunction --principal events.amazonaws.com --source-arn $ruleArn --no-cli-pager | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not grant EventBridge Lambda permission' }
}
$targets = Join-Path $env:TEMP ('team15-eventbridge-' + [guid]::NewGuid().ToString('N') + '.json')
try {
  [System.IO.File]::WriteAllText($targets,(ConvertTo-Json -InputObject @(@{Id='inventory-replenishment-scan';Arn=$fnArn}) -Depth 5),[System.Text.UTF8Encoding]::new($false))
  & aws --endpoint-url $endpoint events put-targets --rule $rule --targets "file://$targets" --no-cli-pager
  if ($LASTEXITCODE -ne 0) { throw 'Could not attach EventBridge target' }
} finally {
  Remove-Item $targets -Force -ErrorAction SilentlyContinue
}
Write-Host 'EventBridge scheduled scan configured: every 5 minutes.' -ForegroundColor Green
& aws --endpoint-url $endpoint events list-targets-by-rule --rule $rule --query 'Targets[].{Id:Id,Arn:Arn}' --output table
