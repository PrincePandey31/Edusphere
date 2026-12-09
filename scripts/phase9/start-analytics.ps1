$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$keys = @('ANALYTICS_INTERNAL_TOKEN','AI_ENABLED','AI_PROVIDER','AI_BASE_URL','AI_MODEL','AI_API_KEY')
$old = @{}
foreach ($key in $keys) { $old[$key] = [Environment]::GetEnvironmentVariable($key,'Process') }
Push-Location (Join-Path $root 'services/learning-analytics')
try {
    foreach ($key in $keys) {
        $line = Get-Content (Join-Path $root 'apps/backend/.env') | Where-Object { $_ -match "^$key=" } | Select-Object -Last 1
        if ($line) { [Environment]::SetEnvironmentVariable($key,($line -split '=',2)[1].Trim(),'Process') }
    }
    if (-not $env:ANALYTICS_INTERNAL_TOKEN) { throw 'Missing Phase 7 analytics token' }
    & .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8100
    if ($LASTEXITCODE -ne 0) { throw 'Analytics service failed' }
} finally {
    Pop-Location
    foreach ($key in $keys) { [Environment]::SetEnvironmentVariable($key,$old[$key],'Process') }
}
