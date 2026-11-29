# CONTAIN — lokaler Start für die Pitch-Inszenierung
param([int]$Port = 8777, [switch]$NoBrowser)

$dir = Split-Path -Parent $MyInvocation.MyCommand.Definition
Set-Location $dir

$py = Get-Command python -ErrorAction SilentlyContinue
if (-not $py) { $py = Get-Command python3 -ErrorAction SilentlyContinue }
if (-not $py) {
    Write-Host "Python nicht gefunden. Alternative: index.html direkt per Doppelklick oeffnen." -ForegroundColor Red
    exit 1
}

$url = "http://127.0.0.1:$Port/"
Write-Host "CONTAIN laeuft auf $url  (Strg+C beendet)" -ForegroundColor Green

if (-not $NoBrowser) {
    Start-Job -ScriptBlock { param($u) Start-Sleep -Seconds 2; Start-Process $u } -ArgumentList $url | Out-Null
}

& $py.Source -m http.server $Port --bind 127.0.0.1
