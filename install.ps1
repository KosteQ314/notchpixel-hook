# Install the opencode-notchpixel plugin into the global OpenCode plugin directory.
$ErrorActionPreference = "Stop"

$source = $PSScriptRoot
$destination = Join-Path $env:USERPROFILE ".config\opencode\plugins\opencode-notchpixel"

New-Item -ItemType Directory -Force -Path $destination | Out-Null
Copy-Item -Path (Join-Path $source "index.ts") -Destination $destination -Force

Write-Host "Installed opencode-notchpixel to:"
Write-Host "  $destination"
Write-Host ""
Write-Host "Restart OpenCode (or run 'opencode service restart') to load the plugin."
