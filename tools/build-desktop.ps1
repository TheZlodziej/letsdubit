<#
.SYNOPSIS
  Builds the Let's dub it! desktop app inside Docker and copies only the installers to dist/desktop/<os>/.
.EXAMPLE
  ./tools/build-desktop.ps1            # Linux and Windows
  ./tools/build-desktop.ps1 -Linux     # AppImage + .deb
  ./tools/build-desktop.ps1 -Windows   # NSIS setup .exe
  ./tools/build-desktop.ps1 -WebUrl https://dub.example.net   # where Copy browser link points
#>
[CmdletBinding()]
param(
  [switch]$Linux,
  [switch]$Windows,
  [string]$WebUrl = '',
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest
)
$ErrorActionPreference = 'Stop'

if ($Rest) {
  Write-Host "Unknown argument: $($Rest -join ' ')"
  Write-Host "Usage: build-desktop.ps1 [-Linux] [-Windows] [-WebUrl URL]   (no OS flag builds both)"
  exit 2
}
if (-not $Linux -and -not $Windows) { $Linux = $true; $Windows = $true }

$root = Split-Path -Parent $PSScriptRoot
$targets = @()
if ($Linux) { $targets += 'linux' }
if ($Windows) { $targets += 'windows' }

foreach ($os in $targets) {
  $dest = Join-Path $root "dist/desktop/$os"
  if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
  Write-Host "Building $os installers..."
  docker build -f "$root/deploy/desktop-build/Dockerfile" --target $os --build-arg "LETSDUBIT_WEB_URL=$WebUrl" --output "type=local,dest=$dest" $root
  if ($LASTEXITCODE -ne 0) {
    if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
    Write-Host "Build for $os failed."
    exit $LASTEXITCODE
  }
  Write-Host "Done: $dest"
  Get-ChildItem $dest | ForEach-Object { Write-Host "  $($_.Name)" }
}
