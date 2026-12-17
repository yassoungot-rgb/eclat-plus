#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Installs the ECLAT-PLUS Windows SMS Agent as an auto-start Windows service.

.EXAMPLE
  .\Install-Service.ps1 -PublishDir "C:\EclatPlus\SmsAgent" -BootstrapSecret "..." -OzekiApiKey "..."
#>
[CmdletBinding()]
param(
  [string]$ServiceName = "EclatPlusSmsAgent",
  [string]$DisplayName = "ECLAT-PLUS SMS Agent",
  [string]$PublishDir = "C:\EclatPlus\SmsAgent",
  [string]$ProjectPath = "",
  [string]$EclatPlusBaseUrl = "https://eclat-plus.apps.grok.bot",
  [string]$BootstrapSecret = "",
  [string]$OzekiApiKey = "",
  [string]$OzekiHost = "127.0.0.1",
  [int]$OzekiPort = 9509,
  [string]$OzekiApiVersion = "v2",
  [int]$SyncIntervalSeconds = 5
)

$ErrorActionPreference = "Stop"

function Write-Info([string]$Message) { Write-Host "[ECLAT-PLUS] $Message" -ForegroundColor Cyan }

if (-not $ProjectPath) {
  $ProjectPath = Join-Path $PSScriptRoot "..\src\EclatPlus.SmsAgent\EclatPlus.SmsAgent.csproj"
}
$ProjectPath = (Resolve-Path $ProjectPath).Path

Write-Info "Publishing self-contained win-x64 worker..."
New-Item -ItemType Directory -Force -Path $PublishDir | Out-Null
$dataDir = "C:\ProgramData\EclatPlus\SmsAgent"
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null

dotnet publish $ProjectPath `
  -c Release `
  -r win-x64 `
  --self-contained true `
  -o $PublishDir `
  /p:PublishSingleFile=false

$exe = Join-Path $PublishDir "EclatPlus.SmsAgent.exe"
if (-not (Test-Path $exe)) {
  throw "Published binary not found: $exe"
}

$example = Join-Path $PublishDir "appsettings.Example.json"
$config = Join-Path $PublishDir "appsettings.json"
if ((Test-Path $example) -and -not (Test-Path $config)) {
  Copy-Item $example $config
}

# Patch config values without echoing secrets
$configObj = Get-Content $config -Raw | ConvertFrom-Json
$configObj.SmsAgent.EclatPlusBaseUrl = $EclatPlusBaseUrl
$configObj.SmsAgent.SyncIntervalSeconds = $SyncIntervalSeconds
$configObj.SmsAgent.ControlFilePath = Join-Path $dataDir "sms-agent.control"
$configObj.SmsAgent.TokenCachePath = Join-Path $dataDir "sms-agent.tokens.json"
$configObj.SmsAgent.Ozeki.Host = $OzekiHost
$configObj.SmsAgent.Ozeki.Port = $OzekiPort
$configObj.SmsAgent.Ozeki.ApiVersion = $OzekiApiVersion
if ($BootstrapSecret) { $configObj.SmsAgent.BootstrapSecret = $BootstrapSecret }
if ($OzekiApiKey) { $configObj.SmsAgent.Ozeki.ApiKey = $OzekiApiKey }
$configObj | ConvertTo-Json -Depth 8 | Set-Content -Path $config -Encoding UTF8
Write-Info "Wrote appsettings.json (secrets not printed)"

$existing = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($existing) {
  Write-Info "Stopping existing service $ServiceName"
  Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue
  sc.exe delete $ServiceName | Out-Null
  Start-Sleep -Seconds 2
}

Write-Info "Creating service $ServiceName (Automatic start)"
New-Service `
  -Name $ServiceName `
  -BinaryPathName "`"$exe`"" `
  -DisplayName $DisplayName `
  -Description "Outbound SMS bridge ECLAT-PLUS <-> Ozeki (GSM / Orange CI)" `
  -StartupType Automatic | Out-Null

# Delayed auto-start helps after modem/network ready
sc.exe config $ServiceName start= delayed-auto | Out-Null
sc.exe failure $ServiceName reset= 86400 actions= restart/5000/restart/15000/restart/60000 | Out-Null

Start-Service -Name $ServiceName
Write-Info "Service started. Status: $((Get-Service $ServiceName).Status)"
Write-Info "Control file: $(Join-Path $dataDir 'sms-agent.control')  (pause|resume|restart)"
Write-Info "Logs: Windows Event Viewer > Applications and Services / console if run interactively"
