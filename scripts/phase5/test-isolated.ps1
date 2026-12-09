$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$oldUrl = $env:DATABASE_URL
$oldFlag = $env:EDUSPHERE_PHASE5_TEST
$db = 'edusphere_p5_' + [Guid]::NewGuid().ToString('N').Substring(0, 12)
$created = $false
function Check-Exit([string]$step) {
    if ($LASTEXITCODE -ne 0) { throw "$step failed (exit $LASTEXITCODE)" }
}
Push-Location $root
try {
    docker compose -f infra/compose.yml exec -T postgres createdb -U edusphere $db
    Check-Exit 'Create isolated database'
    $created = $true
    $env:DATABASE_URL = "postgresql://edusphere:edusphere_dev_password@127.0.0.1:5442/$db"
    $env:EDUSPHERE_PHASE5_TEST = '1'
    npm run db:deploy -w apps/backend
    Check-Exit 'Apply migrations'
    npm run test -w apps/backend -- tests/learning-progress.test.ts
    Check-Exit 'Learning progress integration tests'
} finally {
    if ($null -eq $oldUrl) { Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue } else { $env:DATABASE_URL = $oldUrl }
    if ($null -eq $oldFlag) { Remove-Item Env:EDUSPHERE_PHASE5_TEST -ErrorAction SilentlyContinue } else { $env:EDUSPHERE_PHASE5_TEST = $oldFlag }
    if ($created) {
        docker compose -f infra/compose.yml exec -T postgres dropdb -U edusphere $db
        if ($LASTEXITCODE -ne 0) { Write-Warning "Could not remove isolated database $db" }
    }
    Pop-Location
}
