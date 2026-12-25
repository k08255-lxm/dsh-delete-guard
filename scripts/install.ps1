[CmdletBinding()]
param(
  [ValidateSet('desktop', 'web', 'both')]
  [string]$Profile = 'desktop',
  [ValidateSet('link', 'copy')]
  [string]$Mode = 'link',
  [string]$DshHome = $(if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $HOME '.dsh' })
)

$ErrorActionPreference = 'Stop'
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$RepoRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$PkgName = 'dsh-delete-guard'

# Always ensure client.js is freshly built before installing
Write-Host '==> Building client bundle (client.js)...' -ForegroundColor Cyan
node (Join-Path $RepoRoot 'scripts\build-client.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Failed to build client.js' }

$TargetSource = $RepoRoot
if ($Mode -eq 'copy') {
  $CopyRoot = Join-Path $DshHome 'dsh-delete-guard\plugin'
  Write-Host "==> Copying plugin files to $CopyRoot ..." -ForegroundColor Cyan
  if (Test-Path $CopyRoot) { Remove-Item -LiteralPath $CopyRoot -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $CopyRoot | Out-Null
  $copyItems = @('package.json', 'index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'LICENSE', 'NOTICE', 'README.md', 'bin', 'lib', 'src', 'scripts')
  foreach ($item in $copyItems) {
    $src = Join-Path $RepoRoot $item
    if (Test-Path $src) {
      Copy-Item -Path $src -Destination (Join-Path $CopyRoot $item) -Recurse -Force
    }
  }
  $TargetSource = $CopyRoot
}

$profiles = if ($Profile -eq 'both') { @('desktop', 'web') } else { @($Profile) }
$LinkSpec = 'link:' + ($TargetSource -replace '\\', '/')

foreach ($prof in $profiles) {
  $profDir = Join-Path $DshHome "profiles\$prof"
  $pkgPath = Join-Path $profDir 'package.json'
  if (-not (Test-Path $pkgPath)) {
    Write-Warning "DSH profile not found at $pkgPath — skipping $prof."
    continue
  }

  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $bakPath = "$pkgPath.bak-delete-guard-$stamp"
  Copy-Item -LiteralPath $pkgPath -Destination $bakPath -Force
  Write-Host "  [Backup] $bakPath" -ForegroundColor DarkGray

  $pkg = Get-Content -LiteralPath $pkgPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if (-not $pkg.dependencies) {
    $pkg | Add-Member -NotePropertyName dependencies -NotePropertyValue ([pscustomobject]@{})
  }
  $pkg.dependencies | Add-Member -NotePropertyName $PkgName -NotePropertyValue $LinkSpec -Force

  if (-not $pkg.dsh) { $pkg | Add-Member -NotePropertyName dsh -NotePropertyValue ([pscustomobject]@{}) }
  if (-not $pkg.dsh.profile) { $pkg.dsh | Add-Member -NotePropertyName profile -NotePropertyValue ([pscustomobject]@{}) }
  $bundles = @()
  if ($pkg.dsh.profile.bundles) { $bundles = @($pkg.dsh.profile.bundles) }
  if ($bundles -notcontains $PkgName) {
    $bundles += $PkgName
  }
  $pkg.dsh.profile | Add-Member -NotePropertyName bundles -NotePropertyValue $bundles -Force

  $jsonText = ($pkg | ConvertTo-Json -Depth 12) + "`n"
  [System.IO.File]::WriteAllText($pkgPath, $jsonText, $Utf8NoBom)

  $nmDir = Join-Path $profDir 'node_modules'
  New-Item -ItemType Directory -Force -Path $nmDir | Out-Null
  $linkDst = Join-Path $nmDir $PkgName
  if (Test-Path $linkDst) {
    $item = Get-Item -LiteralPath $linkDst -Force
    if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
      cmd /c rmdir "$linkDst" | Out-Null
    } else {
      Remove-Item -LiteralPath $linkDst -Recurse -Force
    }
  }
  New-Item -ItemType Junction -Path $linkDst -Target $TargetSource | Out-Null
  Write-Host "  [OK] Installed $PkgName into profile '$prof' ($LinkSpec)" -ForegroundColor Green
}

Write-Host ''
Write-Host 'Install complete! Restart DeepSeek Harness (DSH) to load Delete Guard.' -ForegroundColor Green
Write-Host "  Data dir : $(Join-Path $DshHome 'dsh-delete-guard')"
