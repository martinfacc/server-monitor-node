$ErrorActionPreference = "Stop"
$ProjectDir = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectDir
npm install
npm run build
if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env" }
Write-Host "Instalado. Ejecute scripts\start-windows.ps1"

