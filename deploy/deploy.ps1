<#
.SYNOPSIS
  Builds the study app on this laptop and uploads it to the Azure server.

.EXAMPLE
  # First time: upload the app and the secret files, then set the server up.
  .\deploy\deploy.ps1 -Server azureuser@20.1.2.3 -Key C:\Users\me\.ssh\study.pem -Secrets -Setup

  # After a code change: rebuild and upload (logs and secrets on the server are kept).
  .\deploy\deploy.ps1 -Server azureuser@20.1.2.3 -Key C:\Users\me\.ssh\study.pem

  # Every 7 days: renew the Google sign-in, then send only the new token.
  python scripts\google_signin.py
  .\deploy\deploy.ps1 -Server azureuser@20.1.2.3 -Key C:\Users\me\.ssh\study.pem -TokenOnly

  # Is it running, and is Google Drive signed in?
  .\deploy\deploy.ps1 -Server azureuser@20.1.2.3 -Key C:\Users\me\.ssh\study.pem -Status
#>
param(
  [Parameter(Mandatory = $true)][string]$Server,
  [Parameter(Mandatory = $true)][string]$Key,
  [switch]$Secrets,    # also upload backend/.env, google-client.json and google-token.json
  [switch]$Setup,      # run the one-time server set-up after uploading
  [switch]$TokenOnly,  # upload only backend/google-token.json
  [switch]$Status      # show the app's health on the server
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Ssh = @("-i", $Key, "-o", "StrictHostKeyChecking=accept-new")
$Tar = Join-Path $env:SystemRoot "System32\tar.exe"  # Windows' own tar; Git's tar misreads C:\ paths

function Invoke-Checked([string]$What, [scriptblock]$Command) {
  & $Command
  if ($LASTEXITCODE -ne 0) { throw "$What failed (exit code $LASTEXITCODE)" }
}

if (-not (Test-Path -LiteralPath $Key -PathType Leaf)) {
  $found = Get-ChildItem "$HOME\.ssh", "$HOME\Downloads" -Filter *.pem -ErrorAction SilentlyContinue | ForEach-Object FullName
  throw "Key file not found: $Key`nKey files found on this laptop: $($found -join ', ')"
}

# OpenSSH refuses a key file that other Windows users can read, which a downloaded .pem usually is.
icacls $Key /inheritance:r | Out-Null
icacls $Key /grant:r "$($env:USERNAME):(R)" | Out-Null

if ($Status) {
  Invoke-Checked "Status check" { ssh @Ssh $Server "curl -s http://127.0.0.1:8765/api/health; echo; systemctl is-active study caddy" }
  exit 0
}

if ($TokenOnly) {
  Invoke-Checked "Token upload" { scp @Ssh "$Root\backend\google-token.json" "${Server}:study/backend/google-token.json" }
  Invoke-Checked "Restart" { ssh @Ssh $Server "sudo systemctl restart study && sleep 3 && curl -s http://127.0.0.1:8765/api/health" }
  Write-Host "`nNew Google token is on the server. Check that signedIn is true above."
  exit 0
}

Write-Host "== Building the website (study mode: preview pages off)"
Push-Location "$Root\frontend"
try {
  $env:VITE_STUDY_MODE = "on"
  Invoke-Checked "Build" { npm run build }
} finally {
  Remove-Item Env:VITE_STUDY_MODE -ErrorAction SilentlyContinue
  Pop-Location
}

# Record which code version this is, for the header of every participant log.
$commit = (git -C $Root rev-parse HEAD).Trim()
if (git -C $Root status --porcelain) { $commit += "+uncommitted-changes" }
[System.IO.File]::WriteAllText((Join-Path $Root "frontend/dist/version.txt"), $commit)

Write-Host "== Packing the app"
# Every file git knows about or would track (so uncommitted edits are included), plus the
# built website. Ignored files never go: logs, secrets, node_modules, virtual environments.
Push-Location $Root
try {
  $list = Join-Path $env:TEMP "study-files.txt"
  $archive = Join-Path $env:TEMP "study-upload.tgz"
  $files = git ls-files --cached --others --exclude-standard | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf }
  $files += "frontend/dist"
  [System.IO.File]::WriteAllText($list, (($files -join "`n") + "`n"))  # Unix line endings for tar
  Invoke-Checked "Packing" { & $Tar -czf $archive -T $list }
} finally {
  Pop-Location
}

Write-Host "== Uploading"
Invoke-Checked "Upload" { scp @Ssh $archive "${Server}:study-upload.tgz" }
# The website folder is replaced whole, so files from an older build never linger.
$unpack = "mkdir -p study/backend && rm -rf study/frontend/dist && tar -xzf study-upload.tgz -C study && rm study-upload.tgz && sed -i 's/\r$//' study/deploy/*.sh"
Invoke-Checked "Unpacking" { ssh @Ssh $Server $unpack }

if ($Secrets) {
  Write-Host "== Uploading secret files"
  foreach ($f in @(".env", "google-client.json", "google-token.json")) {
    $path = "$Root\backend\$f"
    if (Test-Path $path) { Invoke-Checked "Upload $f" { scp @Ssh $path "${Server}:study/backend/$f" } }
    else { Write-Warning "backend\$f not found on this laptop; skipped" }
  }
}

if ($Setup) {
  Write-Host "== One-time server set-up (a few minutes)"
  Invoke-Checked "Set-up" { ssh @Ssh $Server "bash study/deploy/server_setup.sh" }
} else {
  Write-Host "== Restarting the app"
  Invoke-Checked "Update" { ssh @Ssh $Server "bash study/deploy/server_update.sh" }
}
Write-Host "`nDone."
