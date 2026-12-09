$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Push-Location $root
try {
 $line=Get-Content deploy/.env | Where-Object {$_ -match '^PUBLIC_ORIGIN='} | Select-Object -Last 1
 $origin=($line -split '=',2)[1].TrimEnd('/')
 $ready=Invoke-RestMethod "$origin/ready" -TimeoutSec 15
 if($ready.status -ne 'ready' -or !$ready.database -or !$ready.redis){throw 'API dependencies not ready'}
 $web=Invoke-WebRequest "$origin/" -UseBasicParsing -TimeoutSec 15
 if($web.StatusCode -ne 200){throw 'Frontend unavailable'}
 docker compose --env-file deploy/.env -f deploy/compose.yml exec -T analytics python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8100/ready').read().decode())"
 if($LASTEXITCODE -ne 0){throw 'Analytics not ready'}
 $migration=docker compose --env-file deploy/.env -f deploy/compose.yml ps -a --format json migrate
 if($LASTEXITCODE -ne 0){throw 'Cannot inspect migration job'}
 $m=$migration | ConvertFrom-Json
 if($m.State -ne 'exited' -or $m.ExitCode -ne 0){throw 'Migration job did not complete successfully'}
 $worker=docker compose --env-file deploy/.env -f deploy/compose.yml ps --status running --services worker
 if($LASTEXITCODE -ne 0 -or $worker -notcontains 'worker'){throw 'Worker not running'}
 Write-Host 'Smoke checks passed: gateway, frontend, API dependencies, analytics, migration and worker process.'
} finally {Pop-Location}
