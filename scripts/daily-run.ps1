$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

Write-Host "=== 1. Syncing Bombay High Court (Nagpur Bench) ==="
node scripts/sync-court.mjs

Write-Host "=== 2. Uploading any new order PDFs to Google Drive ==="
node scripts/upload-drive.mjs

Write-Host "=== 3. Rebuilding Blogger code & feed ==="
node scripts/build-blog.mjs

Write-Host "=== 4. Updating register feed on Google Drive ==="
node scripts/upload-feed.mjs

Write-Host "=== Daily sync finished successfully ==="
