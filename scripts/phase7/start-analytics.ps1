$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$line = Get-Content (Join-Path $root 'apps/backend/.env') | Where-Object { $_ -match '^ANALYTICS_INTERNAL_TOKEN=' } | Select-Object -First 1
if (-not $line) { throw 'Run Phase 7 installer first.' }
$previous = $env:ANALYTICS_INTERNAL_TOKEN
$env:ANALYTICS_INTERNAL_TOKEN = $line.Substring('ANALYTICS_INTERNAL_TOKEN='.Length).Trim()
if (-not $env:ANALYTICS_INTERNAL_TOKEN) { throw 'Analytics token missing.' }
Push-Location (Join-Path $root 'services/learning-analytics')
try {
    & .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8100
    if ($LASTEXITCODE -ne 0) { throw 'Analytics service failed.' }
} finally {
    Pop-Location
    $env:ANALYTICS_INTERNAL_TOKEN = $previous
}
