# Sets up EventBridge for Sales in Floci. Run once, after deploy-sales-floci.ps1:
#   powershell -ExecutionPolicy Bypass -File backend\lambdas\sales\deploy\setup-sales-events.ps1
# Safe to run again.
#
# Creates:
#   bus      team15-sales                         where Sales events go (Source "team15.sales")
#   rule     team15-sales-publisher-every-minute  runs the Lambda team15-sales-publisher once a minute
#   rule     team15-sales-to-queue                copies every Sales event into the queue team15-sales-events,
#                                                 so you can see them (Products/Inventory add their own rules)
# (A queue, not a log: Floci does not deliver EventBridge events into CloudWatch Logs.)

$ErrorActionPreference = "Stop"

$endpoint = "http://localhost:4566"
$busName = "team15-sales"
$publisherName = "team15-sales-publisher"
$scheduleRule = "team15-sales-publisher-every-minute"
$copyRule = "team15-sales-to-queue"
$queueName = "team15-sales-events"
$region = "us-east-1"
$account = "000000000000"

$env:AWS_ACCESS_KEY_ID = "test"
$env:AWS_SECRET_ACCESS_KEY = "test"
$env:AWS_DEFAULT_REGION = $region
$env:AWS_EC2_METADATA_DISABLED = "true"
$env:AWS_PAGER = ""

function Invoke-Floci {
    $ErrorActionPreference = "Continue"
    $output = & aws --endpoint-url $endpoint @args 2>&1
    if ($LASTEXITCODE -ne 0) { throw "aws $($args[0]) $($args[1]) failed: $output" }
    return $output
}
# Runs a command that may fail only because the thing already exists.
function Invoke-Once {
    try { Invoke-Floci @args | Out-Null }
    catch { if ("$_" -notmatch "AlreadyExists|ResourceConflict|already exists") { throw } }
}

# 1. The Sales event bus.
Write-Host "Event bus: $busName"
Invoke-Once events create-event-bus --name $busName

# 2. Run the publisher once a minute.
Write-Host "Schedule: $publisherName every minute"
$publisherArn = "arn:aws:lambda:${region}:${account}:function:${publisherName}"
$ruleArn = Invoke-Floci events put-rule --name $scheduleRule --schedule-expression "rate(1 minute)" --state ENABLED --query RuleArn --output text
Invoke-Floci events put-targets --rule $scheduleRule --targets "Id=publisher,Arn=$publisherArn" | Out-Null
Invoke-Once lambda add-permission --function-name $publisherName --statement-id "$scheduleRule" `
    --action lambda:InvokeFunction --principal events.amazonaws.com --source-arn $ruleArn

# 3. Keep a copy of every Sales event in a queue, to see them.
Write-Host "Copy: every Sales event -> queue $queueName"
$queueUrl = Invoke-Floci sqs create-queue --queue-name $queueName --query QueueUrl --output text
$pattern = '{"source":["team15.sales"]}'
$patternFile = Join-Path $env:TEMP "team15-sales-pattern.json"
[System.IO.File]::WriteAllText($patternFile, $pattern, [System.Text.UTF8Encoding]::new($false))
try {
    Invoke-Floci events put-rule --name $copyRule --event-bus-name $busName --event-pattern "file://$patternFile" --state ENABLED | Out-Null
}
finally { Remove-Item $patternFile -Force }
Invoke-Floci events put-targets --rule $copyRule --event-bus-name $busName `
    --targets "Id=queue,Arn=arn:aws:sqs:${region}:${account}:${queueName}" | Out-Null

Write-Host ""
Write-Host "Sales events are connected to EventBridge." -ForegroundColor Green
Write-Host "About a minute after a sale, see the events with:"
Write-Host "aws --endpoint-url $endpoint sqs receive-message --queue-url $queueUrl --max-number-of-messages 10 --query `"Messages[].Body`""
