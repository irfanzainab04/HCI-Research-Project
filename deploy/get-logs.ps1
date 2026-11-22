<#
.SYNOPSIS
  Downloads the participant logs from the Azure server into logs\server-<date>\ on this laptop.
  Screen recordings are left out: they are already in Google Drive.

.EXAMPLE
  .\deploy\get-logs.ps1 -Server azureuser@20.1.2.3 -Key C:\Users\me\.ssh\study.pem
  python scripts\logs_to_tables.py logs\server-20261201 --out analysis\tables
  python scripts\log_report.py logs\server-20261201
#>
param(
  [Parameter(Mandatory = $true)][string]$Server,
  [Parameter(Mandatory = $true)][string]$Key
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Ssh = @("-i", $Key, "-o", "StrictHostKeyChecking=accept-new")
$Tar = Join-Path $env:SystemRoot "System32\tar.exe"  # Windows' own tar; Git's tar misreads C:\ paths
$Out = Join-Path $Root ("logs\server-" + (Get-Date -Format "yyyyMMdd"))
New-Item -ItemType Directory -Force $Out | Out-Null

ssh @Ssh $Server "tar -czf logs.tgz -C study/logs --exclude=./recordings --exclude=./e2e ."
if ($LASTEXITCODE -ne 0) { throw "Packing the logs on the server failed" }
scp @Ssh "${Server}:logs.tgz" "$Out\logs.tgz"
if ($LASTEXITCODE -ne 0) { throw "Download failed" }
& $Tar -xzf "$Out\logs.tgz" -C $Out
Remove-Item "$Out\logs.tgz"
ssh @Ssh $Server "rm logs.tgz"

$count = (Get-ChildItem $Out -Filter *.jsonl).Count
Write-Host "Downloaded $count participant logs to $Out"
