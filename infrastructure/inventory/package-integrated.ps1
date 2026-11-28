# Run from anywhere: powershell -ExecutionPolicy Bypass -File infrastructure\inventory\package-integrated.ps1
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$backend = Join-Path $root 'backend'
$inventory = Join-Path $backend 'lambdas\inventory'
$zip = Join-Path $inventory 'team15-inventory-integrated.zip'
$stage = Join-Path $env:TEMP ('team15-inventory-package-' + [guid]::NewGuid().ToString('N'))

foreach ($name in @('package.json','package-lock.json')) {
  if (-not (Test-Path (Join-Path $backend $name))) { throw "Missing backend/$name" }
}
if (-not (Test-Path (Join-Path $inventory 'reorder-scan-handler.js'))) {
  throw 'Missing backend/lambdas/inventory/reorder-scan-handler.js'
}
New-Item -ItemType Directory -Force -Path (Join-Path $stage 'lambdas\inventory') | Out-Null
try {
  Copy-Item (Join-Path $backend 'package.json') $stage
  Copy-Item (Join-Path $backend 'package-lock.json') $stage
  Copy-Item (Join-Path $backend 'shared') (Join-Path $stage 'shared') -Recurse
  $destination = Join-Path $stage 'lambdas\inventory'
  foreach ($entry in @('app.js','lambda-entry.js','handler.js','reorder-scan-handler.js',
     'config','controllers','handler','middleware','models','repositories','routes','services')) {
    $source = Join-Path $inventory $entry
    if (Test-Path $source) { Copy-Item $source $destination -Recurse -Force }
  }
  Push-Location $stage
  try {
    npm ci --omit=dev
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
  } finally { Pop-Location }
  if (Test-Path $zip) { Remove-Item $zip -Force }
  tar -a -cf $zip -C $stage .
  if ($LASTEXITCODE -ne 0) { throw 'Cannot create ZIP' }
  $entries = tar -tf $zip
  foreach ($required in @('lambdas/inventory/lambda-entry.js','lambdas/inventory/reorder-scan-handler.js','shared/auth/authenticate.js','node_modules/pg/package.json')) {
    if (-not ($entries | Where-Object { $_.TrimStart('.','/') -eq $required })) {
      throw "ZIP missing: $required"
    }
  }
  Write-Host "Integrated Inventory ZIP created: $zip" -ForegroundColor Green
  Get-Item $zip | Select-Object Name,Length
} finally {
  Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
}
