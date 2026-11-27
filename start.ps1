# Lance Confluence (backend + frontend) sous Windows.
# Usage : clic droit > "Exécuter avec PowerShell", ou  .\start.ps1  [-Seed]
param([switch]$Seed)
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

# Python : venv si présent, sinon installation standard
$py = Join-Path $root "backend\.venv\Scripts\python.exe"
if (-not (Test-Path $py)) {
    $sys = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
    if (-not (Test-Path $sys)) { $sys = "python" }
    & $sys -m venv (Join-Path $root "backend\.venv")
    & $py -m pip install -q -r (Join-Path $root "backend\requirements.txt")
    $Seed = $true
}
# Node portable si absent du PATH
$nodeDir = "$env:LOCALAPPDATA\Programs\node\node-v22.11.0-win-x64"
if (-not (Get-Command npm -ErrorAction SilentlyContinue) -and (Test-Path $nodeDir)) { $env:Path = "$nodeDir;$env:Path" }

# Clé de signature des sessions : générée une fois dans backend/.env si absente
$envFile = Join-Path $root "backend\.env"
if (-not (Test-Path $envFile) -or -not (Select-String -Path $envFile -Pattern "^GP_SECRET=.+" -Quiet)) {
    $bytes = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    Add-Content -Path $envFile -Value ("GP_SECRET=" + [Convert]::ToBase64String($bytes)) -Encoding utf8
}

Push-Location (Join-Path $root "backend")
if ($Seed -or -not (Test-Path "grouppilot.db")) { & $py seed.py }
Pop-Location

Push-Location (Join-Path $root "frontend")
if (-not (Test-Path "node_modules")) { npm install --no-audit --no-fund }
Pop-Location

Start-Process -FilePath $py -ArgumentList "-m uvicorn app.main:app --reload --port 8000" -WorkingDirectory (Join-Path $root "backend")
Start-Process -FilePath "cmd.exe" -ArgumentList "/k npm run dev" -WorkingDirectory (Join-Path $root "frontend")
Start-Sleep -Seconds 4
Start-Process "http://localhost:5173"
