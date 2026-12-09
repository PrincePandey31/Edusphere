$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$db = 'edusphere_p16_' + [guid]::NewGuid().ToString('N').Substring(0,12)
$created = $false
$keys = @('DATABASE_URL','EDUSPHERE_PHASE16_TEST')
$old = @{}
foreach($key in $keys){$old[$key] = [Environment]::GetEnvironmentVariable($key,'Process')}
function Check-Exit([string]$step){if($LASTEXITCODE -ne 0){throw "$step failed (exit $LASTEXITCODE)"}}
Push-Location $root
try {
    docker compose -f infra/compose.yml exec -T postgres createdb -U edusphere $db
    Check-Exit 'Create isolated incident database'
    $created = $true
    $env:DATABASE_URL = "postgresql://edusphere:edusphere_dev_password@127.0.0.1:5442/$db"
    $env:EDUSPHERE_PHASE16_TEST = '1'
    npm run db:deploy -w apps/backend
    Check-Exit 'Apply migrations'
    npm run test -w apps/backend -- tests/incident-recovery.test.ts
    Check-Exit 'Incident recovery tests'
} finally {
    foreach($key in $keys){[Environment]::SetEnvironmentVariable($key,$old[$key],'Process')}
    try {
        if($created){
            docker compose -f infra/compose.yml exec -T postgres dropdb -U edusphere $db
            Check-Exit 'Remove isolated incident database'
        }
    } finally {Pop-Location}
}
