#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Stops and removes the ECLAT-PLUS Windows SMS Agent service.
#>
[CmdletBinding()]
param(
  [string]$ServiceName = "EclatPlusSmsAgent",
  [switch]$RemovePublishDir,
  [string]$PublishDir = "C:\EclatPlus\SmsAgent",
  [switch]$RemoveDataDir
)

$ErrorActionPreference = "Stop"

function Write-Info([string]$Message) { Write-Host "[ECLAT-PLUS] $Message" -ForegroundColor Cyan }

$svc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($svc) {
  Write-Info "Stopping $ServiceName"
  Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 1
  sc.exe delete $ServiceName | Out-Null
  Write-Info "Service removed"
} else {
  Write-Info "Service $ServiceName not found"
}

if ($RemovePublishDir -and (Test-Path $PublishDir)) {
  Remove-Item -Recurse -Force $PublishDir
  Write-Info "Removed $PublishDir"
}

if ($RemoveDataDir) {
  $dataDir = "C:\ProgramData\EclatPlus\SmsAgent"
  if (Test-Path $dataDir) {
    Remove-Item -Recurse -Force $dataDir
    Write-Info "Removed $dataDir"
  }
}

Write-Info "Uninstall complete"
