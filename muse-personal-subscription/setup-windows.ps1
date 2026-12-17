param([switch]$SkipInstall)
$ErrorActionPreference = 'Stop'

Write-Host 'Muse Personal Agent for Buzz - Windows setup' -ForegroundColor Cyan
Write-Host 'This uses the unofficial muse-cli project and stores exported muse.ai cookies in your user profile.' -ForegroundColor Yellow
Write-Host 'It is not affiliated with or endorsed by Meta.' -ForegroundColor Yellow

if (-not $SkipInstall) {
  if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
    throw 'uv is required. Install it from https://docs.astral.sh/uv/getting-started/installation/ and rerun this script.'
  }
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw 'Node.js/npm is required for the Chrome login helper. Install Node.js LTS and rerun this script.'
  }
  uv tool install muse-cli
  if ($LASTEXITCODE -ne 0) { throw 'muse-cli installation failed.' }
  npm install -g agent-browser
  if ($LASTEXITCODE -ne 0) { throw 'agent-browser installation failed.' }
}

$python = Join-Path $env:APPDATA 'uv\tools\muse-cli\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python)) {
  throw 'muse-cli Python was not found. Run: uv tool install muse-cli'
}

$chrome = @(
  (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
  (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
  (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if (-not $chrome) {
  throw 'Google Chrome was not found. Use Firefox instead: sign in at https://muse.ai/ and run muse-cli auth export --browser firefox.'
}

Start-Process -FilePath $chrome -ArgumentList 'https://muse.ai/','chrome://inspect/#remote-debugging'
Write-Host ''
Write-Host 'In this SAME Chrome window:' -ForegroundColor Cyan
Write-Host '  1. Sign in at https://muse.ai/.'
Write-Host '  2. At chrome://inspect/#remote-debugging, enable Allow remote debugging for this browser instance.'
Write-Host '  3. Leave the muse.ai tab open.'
Write-Host ''
$answer = Read-Host 'Type EXPORT to copy the muse.ai browser session into muse-cli'
if ($answer -cne 'EXPORT') { throw 'Cookie export cancelled.' }

& $python (Join-Path $PSScriptRoot 'windows-auth-export.py')
if ($LASTEXITCODE -ne 0) {
  throw 'Cookie export failed. If Chrome is waiting for approval, click Allow and rerun with: .\setup-windows.ps1 -SkipInstall'
}

$museCli = Join-Path (Split-Path -Parent $python) 'muse-cli.exe'
if (-not (Test-Path -LiteralPath $museCli)) { $museCli = 'muse-cli' }
& $museCli status
if ($LASTEXITCODE -ne 0) { throw 'muse-cli could not read the Muse account after export.' }
Write-Host ''
Write-Host 'Muse authentication is ready. Install this folder in Buzz and run Test Muse connection.' -ForegroundColor Green
