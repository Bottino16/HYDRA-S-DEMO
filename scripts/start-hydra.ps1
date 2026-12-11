param([string]$Domain, [ValidateRange(1,65535)][int]$Port = 3000, [switch]$Local)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    if ($Local) {
        & node scripts/start-ngrok.js --local --port $Port
    } else {
        if (-not $Domain) { throw 'Informe -Domain https://SEU-DOMINIO.ngrok-free.app ou utilize -Local.' }
        & node scripts/start-ngrok.js --domain $Domain --port $Port
    }
    if ($LASTEXITCODE -ne 0) { throw 'Inicialização encerrada com erro.' }
} finally { Pop-Location }
