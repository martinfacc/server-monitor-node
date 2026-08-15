$ErrorActionPreference = "Stop"
$ProjectDir = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectDir
$NodeMajor = [int](node -p "process.versions.node.split('.')[0]")
if ($NodeMajor -lt 20 -or $NodeMajor -ge 24) {
  throw "Se requiere Node.js 20 o 22 LTS; versión detectada: $(node --version)"
}
npm ci
npm run build
if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env" }
& "$PSScriptRoot\register-windows-task.ps1"
Write-Host "Instalado y configurado para iniciar automáticamente al entrar en Windows."
