# Run after: cd backend; npm ci --omit=dev
# Packages only production backend files needed by BOTH Products Lambda handlers.
# Never packages .env, frontend, credentials, local test data, or source git history.
param([string]$OutputDirectory = "release")

$ErrorActionPreference = "Stop"
$project = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$backend = Join-Path $project "backend"
$modules = Join-Path $backend "node_modules"
if (!(Test-Path (Join-Path $modules "serverless-http"))) {
  throw "Install backend production dependencies first: npm --prefix backend ci --omit=dev"
}

$destinationDirectory = if ([System.IO.Path]::IsPathRooted($OutputDirectory)) {
  $OutputDirectory
} else {
  Join-Path $project $OutputDirectory
}
New-Item -ItemType Directory -Force -Path $destinationDirectory | Out-Null
$target = Join-Path $destinationDirectory ("team15-products-lambda-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".zip")
$temporary = Join-Path ([System.IO.Path]::GetTempPath()) ("team15-products-" + [guid]::NewGuid().ToString("N"))

try {
  New-Item -ItemType Directory -Path $temporary | Out-Null
  New-Item -ItemType Directory -Path (Join-Path $temporary "lambdas") | Out-Null
  Copy-Item -LiteralPath (Join-Path $backend "lambdas/products") -Destination (Join-Path $temporary "lambdas") -Recurse
  Copy-Item -LiteralPath (Join-Path $backend "shared") -Destination $temporary -Recurse
  Copy-Item -LiteralPath $modules -Destination $temporary -Recurse
  Copy-Item -LiteralPath (Join-Path $backend "package.json") -Destination $temporary
  Compress-Archive -Path (Join-Path $temporary "*") -DestinationPath $target -CompressionLevel Optimal
  Write-Host "Lambda package created: $target"
  Write-Host "It has not been uploaded or deployed."
} finally {
  if (Test-Path $temporary) { Remove-Item -LiteralPath $temporary -Recurse -Force }
}
