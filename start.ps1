# ==============================================================================
# RIT SAAS — INICIAR AMBIENTE DE TESTE LOCAL (WINDOWS)
# ==============================================================================
# Roda 100% na sua máquina local (API :3000 + App :8080 + Portal :8081),
# usando banco isolado em ./data e Mercado Pago Sandbox — sem tocar na VPS 2.
# ==============================================================================

$ErrorActionPreference = 'Stop'

Write-Host "==============================================================" -ForegroundColor Cyan
Write-Host "         INICIANDO AMBIENTE DE TESTE LOCAL DO RIT             " -ForegroundColor Cyan
Write-Host "==============================================================" -ForegroundColor Cyan

$apiCmd = @"
Set-Location '$PSScriptRoot\api'
`$env:DATA_DIR = '$PSScriptRoot\data'
`$env:PORT = '3000'
`$env:ORIGIN = 'http://localhost:8080'
`$env:PORTAL_URL = 'http://localhost:8081'
`$env:PASSWORD_LOGIN = '1'
`$env:SQLITE_JSON_MIRROR = '0'
`$env:MERCADO_PAGO_SANDBOX = '1'
`$env:TRUST_PROXY = '1'
node --env-file=../.env server.js
"@

Write-Host "[1/3] Iniciando API Backend Local (Porta 3000, SQLite ./data)..." -ForegroundColor Yellow
Start-Process powershell -WindowStyle Minimized -ArgumentList "-NoExit", "-Command", $apiCmd

Write-Host "[2/3] Iniciando App de Treino do Aluno Local (Porta 8080)..." -ForegroundColor Yellow
Start-Process powershell -WindowStyle Minimized -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\frontend'; npm run dev"

Write-Host "[3/3] Iniciando Portal de Gestao & Academia Local (Porta 8081)..." -ForegroundColor Yellow
Start-Process powershell -WindowStyle Minimized -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\portal'; npm run dev"

Write-Host "Aguardando API responder em http://127.0.0.1:3000/api/health..." -ForegroundColor Yellow
$ready = $false
for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Milliseconds 500
    try {
        $h = Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/health" -TimeoutSec 2
        if ($h.ok -eq $true) {
            $ready = $true
            break
        }
    } catch {}
}

if ($ready) {
    Write-Host "API local pronta! Abrindo aplicacoes no navegador..." -ForegroundColor Green
} else {
    Write-Host "Servicos iniciando em segundo plano; abrindo navegador..." -ForegroundColor Yellow
}

Start-Process "http://localhost:8081"
Start-Process "http://localhost:8080"

Write-Host "==============================================================" -ForegroundColor Green
Write-Host " AMBIENTE DE TESTE LOCAL (SEM IMPACTO NA VPS 2)" -ForegroundColor Green
Write-Host " - Portal & Landing (Gestao): http://localhost:8081" -ForegroundColor Green
Write-Host " - App do Aluno:              http://localhost:8080" -ForegroundColor Green
Write-Host " - API Health:                http://127.0.0.1:3000/api/health" -ForegroundColor Green
Write-Host "==============================================================" -ForegroundColor Green
