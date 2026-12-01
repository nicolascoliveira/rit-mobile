# ==============================================================================
# RIT SAAS — VERIFICAÇÃO COMPLETA DO AMBIENTE DE TESTE LOCAL (WINDOWS)
# ==============================================================================
# Uso:
#   powershell -ExecutionPolicy Bypass -File .\scripts\verify-local.ps1
#
# Executa, 100% na máquina local (sem tocar na VPS 2):
#   1. Suite crítica da API (api/npm run test:critical)
#   2. Build de produção do App do Aluno (frontend/npm run build)
#   3. Build de produção do Portal B2B (portal/npm run build)
#   4. Smoke test ao vivo (API + Frontend + Portal em portas locais isoladas)
# ==============================================================================

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

function Show-Progress {
    param(
        [int]$Step,
        [int]$Total,
        [string]$Label
    )
    $pct = [int][math]::Floor(($Step * 100.0) / $Total)
    $filled = [int][math]::Floor($pct / 10)
    $empty = 10 - $filled
    $bar = ('#' * $filled) + ('-' * $empty)
    Write-Host ("[{0}] {1,3}% ({2}/{3}) - {4}" -f $bar, $pct, $Step, $Total, $Label)
}

function Invoke-StepCommand {
    param(
        [string]$WorkDir,
        [string]$FilePath,
        [string[]]$Arguments
    )
    Push-Location $WorkDir
    try {
        & $FilePath @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "Comando falhou com codigo $LASTEXITCODE em $WorkDir"
        }
    } finally {
        Pop-Location
    }
}

$totalSteps = 4
Write-Host "==============================================================" -ForegroundColor Cyan
Write-Host "  RIT — VALIDACAO DO AMBIENTE DE TESTES LOCAL (PRE-DEPLOY)   " -ForegroundColor Cyan
Write-Host "==============================================================" -ForegroundColor Cyan

# Etapa 1/4: Testes críticos da API
Show-Progress -Step 1 -Total $totalSteps -Label "Rodando suite critica da API (npm run test:critical)"
Invoke-StepCommand -WorkDir (Join-Path $RepoRoot 'api') -FilePath 'npm.cmd' -Arguments @('run', 'test:critical')

# Etapa 2/4: Build do App do Aluno (frontend)
Show-Progress -Step 2 -Total $totalSteps -Label "Compilando App do Aluno (frontend/npm run build)"
Invoke-StepCommand -WorkDir (Join-Path $RepoRoot 'frontend') -FilePath 'npm.cmd' -Arguments @('run', 'build')

# Etapa 3/4: Build do Portal B2B (portal)
Show-Progress -Step 3 -Total $totalSteps -Label "Compilando Portal B2B (portal/npm run build)"
Invoke-StepCommand -WorkDir (Join-Path $RepoRoot 'portal') -FilePath 'npm.cmd' -Arguments @('run', 'build')

# Etapa 4/4: Smoke test ao vivo em portas locais isoladas (API 3100, Web 8180, Portal 8181)
Show-Progress -Step 4 -Total $totalSteps -Label "Smoke test ao vivo local (API + App + Portal)"

$smokeApiPort = 3100
$smokeWebPort = 8180
$smokePortalPort = 8181
$smokeDataDir = Join-Path $RepoRoot 'data'

$procs = @()
try {
    $env:PORT = "$smokeApiPort"
    $env:DATA_DIR = $smokeDataDir
    $env:ORIGIN = "http://localhost:$smokeWebPort"
    $env:PORTAL_URL = "http://localhost:$smokePortalPort"
    $env:PASSWORD_LOGIN = '1'
    $env:SQLITE_JSON_MIRROR = '0'
    $env:MERCADO_PAGO_SANDBOX = '1'
    $env:TRUST_PROXY = '1'

    $apiProc = Start-Process -FilePath 'node' `
        -ArgumentList @('--env-file=../.env', 'server.js') `
        -WorkingDirectory (Join-Path $RepoRoot 'api') `
        -PassThru -WindowStyle Hidden
    $procs += $apiProc

    # Aguardar API responder /api/health
    $apiReady = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        try {
            $health = Invoke-RestMethod -Uri "http://127.0.0.1:$smokeApiPort/api/health" -TimeoutSec 2
            if ($health.ok -eq $true -and $health.writable -eq $true) {
                $apiReady = $true
                Write-Host "  [OK] API local respondeu /api/health (users=$($health.users), writable=$($health.writable))" -ForegroundColor Green
                break
            }
        } catch {
            # ainda subindo
        }
    }
    if (-not $apiReady) {
        throw "API local nao respondeu /api/health em http://127.0.0.1:$smokeApiPort"
    }

    # Subir Vite dev servers para App e Portal apontando para a API smoke
    $env:API_TARGET = "http://127.0.0.1:$smokeApiPort"
    $env:API_ORIGIN = "http://localhost:$smokeWebPort"

    $webProc = Start-Process -FilePath 'npx.cmd' `
        -ArgumentList @('vite', '--port', "$smokeWebPort", '--strictPort') `
        -WorkingDirectory (Join-Path $RepoRoot 'frontend') `
        -PassThru -WindowStyle Hidden
    $procs += $webProc

    $portalProc = Start-Process -FilePath 'npx.cmd' `
        -ArgumentList @('vite', '--port', "$smokePortalPort", '--strictPort') `
        -WorkingDirectory (Join-Path $RepoRoot 'portal') `
        -PassThru -WindowStyle Hidden
    $procs += $portalProc

    $checks = @(
        @{ Name = 'App do Aluno (HTML)'; Url = "http://localhost:$smokeWebPort/" },
        @{ Name = 'App do Aluno (/api/health proxy)'; Url = "http://localhost:$smokeWebPort/api/health" },
        @{ Name = 'Portal B2B (HTML)'; Url = "http://localhost:$smokePortalPort/" },
        @{ Name = 'Portal B2B (/api/health proxy)'; Url = "http://localhost:$smokePortalPort/api/health" },
        @{ Name = 'Portal B2B (/termos)'; Url = "http://localhost:$smokePortalPort/termos" },
        @{ Name = 'Portal B2B (/privacidade)'; Url = "http://localhost:$smokePortalPort/privacidade" }
    )

    foreach ($chk in $checks) {
        $ok = $false
        for ($i = 0; $i -lt 30; $i++) {
            try {
                $resp = Invoke-WebRequest -Uri $chk.Url -UseBasicParsing -TimeoutSec 3
                if ($resp.StatusCode -eq 200) {
                    $ok = $true
                    Write-Host ("  [OK] {0} -> HTTP {1}" -f $chk.Name, $resp.StatusCode) -ForegroundColor Green
                    break
                }
            } catch {
                Start-Sleep -Milliseconds 500
            }
        }
        if (-not $ok) {
            throw "Falha no smoke test: $($chk.Name) ($($chk.Url))"
        }
    }
} finally {
    foreach ($p in $procs) {
        if ($p -and -not $p.HasExited) {
            try {
                taskkill /PID $p.Id /T /F 2>$null | Out-Null
            } catch {
                Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
            }
        }
    }
}

Write-Host "[##########] 100% (4/4) - Ambiente de teste local 100% validado!" -ForegroundColor Green
