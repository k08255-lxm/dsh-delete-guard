[CmdletBinding()]
param(
  [ValidateSet('desktop', 'web', 'both')]
  [string]$Profile = 'desktop',
  [string]$DshHome = $(if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $HOME '.dsh' }),
  [switch]$PurgeData
)

$ErrorActionPreference = 'Stop'
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$PkgName = 'dsh-delete-guard'
$profiles = if ($Profile -eq 'both') { @('desktop', 'web') } else { @($Profile) }

foreach ($prof in $profiles) {
  $profDir = Join-Path $DshHome "profiles\$prof"
  $pkgPath = Join-Path $profDir 'package.json'
  if (Test-Path $pkgPath) {
    $pkg = Get-Content -LiteralPath $pkgPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($pkg.dependencies -and $pkg.dependencies.PSObject.Properties.Name -contains $PkgName) {
      $pkg.dependencies.PSObject.Properties.Remove($PkgName)
    }
    if ($pkg.dsh -and $pkg.dsh.profile -and $pkg.dsh.profile.bundles) {
      $filtered = @($pkg.dsh.profile.bundles | Where-Object { $_ -ne $PkgName })
      $pkg.dsh.profile.bundles = $filtered
    }
    $jsonText = ($pkg | ConvertTo-Json -Depth 12) + "`n"
    [System.IO.File]::WriteAllText($pkgPath, $jsonText, $Utf8NoBom)
  }

  $linkDst = Join-Path $profDir "node_modules\$PkgName"
  if (Test-Path $linkDst) {
    $item = Get-Item -LiteralPath $linkDst -Force
    if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
      cmd /c rmdir "$linkDst" | Out-Null
    } else {
      Remove-Item -LiteralPath $linkDst -Recurse -Force
    }
  }
  Write-Host "  [OK] Removed $PkgName from profile '$prof'" -ForegroundColor Green
}

if ($PurgeData) {
  $dataDir = Join-Path $DshHome 'dsh-delete-guard'
  if (Test-Path $dataDir) {
    Remove-Item -LiteralPath $dataDir -Recurse -Force
    Write-Host "  [OK] Purged data directory: $dataDir" -ForegroundColor Yellow
  }
}

Write-Host 'Uninstall complete! Restart DeepSeek Harness (DSH) to take effect.' -ForegroundColor Green
