$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$oldUrl = $env:DATABASE_URL
$oldFlag = $env:EDUSPHERE_PHASE9_TEST
$db = 'edusphere_p9_' + [Guid]::NewGuid().ToString('N').Substring(0, 12)
$created = $false
$keys = @('ANALYTICS_INTERNAL_TOKEN','AI_ENABLED','AI_PROVIDER','ANALYTICS_SERVICE_URL')
$oldSettings = @{}
foreach ($key in $keys) { $oldSettings[$key] = [Environment]::GetEnvironmentVariable($key,'Process') }
function Check-Exit([string]$step) {
    if ($LASTEXITCODE -ne 0) { throw "$step failed (exit $LASTEXITCODE)" }
}
Push-Location $root
try {
    docker compose -f infra/compose.yml exec -T postgres createdb -U edusphere $db
    Check-Exit 'Create isolated database'
    $created = $true
    $env:DATABASE_URL = "postgresql://edusphere:edusphere_dev_password@127.0.0.1:5442/$db"
    $env:EDUSPHERE_PHASE9_TEST = '1'
    $line = Get-Content apps/backend/.env | Where-Object { $_ -match '^ANALYTICS_INTERNAL_TOKEN=' } | Select-Object -Last 1
    if (-not $line) { throw 'Phase 7 analytics token required' }
    $env:ANALYTICS_INTERNAL_TOKEN = ($line -split '=',2)[1].Trim()
    $env:ANALYTICS_SERVICE_URL = 'http://127.0.0.1:8100'
    $env:AI_ENABLED = 'true'
    $env:AI_PROVIDER = 'mock'
    Invoke-RestMethod http://127.0.0.1:8100/health | Out-Null
    $probe = Invoke-RestMethod -Uri 'http://127.0.0.1:8100/v1/ai/index' -Method Post -Headers @{'X-Internal-Token'=$env:ANALYTICS_INTERNAL_TOKEN} -ContentType 'application/json' -Body '{"question":"python","documents":[]}'
    if ($probe.version -ne 'hash-128-v1') { throw 'Start Phase 9 analytics service with AI enabled' }
    npm run db:deploy -w apps/backend
    Check-Exit 'Apply migrations'
    npm run test -w apps/backend -- tests/ai-learning.test.ts
    Check-Exit 'AI integration tests'
} finally {
    foreach ($key in $keys) { [Environment]::SetEnvironmentVariable($key,$oldSettings[$key],'Process') }
    if ($null -eq $oldUrl) { Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue } else { $env:DATABASE_URL = $oldUrl }
    if ($null -eq $oldFlag) { Remove-Item Env:EDUSPHERE_PHASE9_TEST -ErrorAction SilentlyContinue } else { $env:EDUSPHERE_PHASE9_TEST = $oldFlag }
    if ($created) {
        docker compose -f infra/compose.yml exec -T postgres dropdb -U edusphere $db
        if ($LASTEXITCODE -ne 0) { Write-Warning "Could not remove isolated database $db" }
    }
    Pop-Location
}
