param([Parameter(Mandatory=$true)][string]$Origin)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$Origin=$Origin.TrimEnd('/')
if($Origin -notmatch '^https://([a-z0-9-]+\.trycloudflare\.com|[a-z0-9-]+\.[a-z0-9-]+\.ts\.net(?::8443|:10000)?)$' -and $Origin -ne 'http://localhost:8085'){throw 'Use the exact HTTPS Quick Tunnel origin, or http://localhost:8085 to restore local mode.'}
Push-Location $root
try {
 $file=Join-Path $root 'deploy/.env'
 if(!(Test-Path $file)){throw 'Run Phase 13 init-env.ps1 first.'}
 $text=[IO.File]::ReadAllText($file)
 if([regex]::Matches($text,'(?m)^PUBLIC_ORIGIN=[^\r\n]*').Count -ne 1){throw 'Expected one PUBLIC_ORIGIN setting.'}
 $updated=[regex]::Replace($text,'(?m)^PUBLIC_ORIGIN=[^\r\n]*',"PUBLIC_ORIGIN=$Origin")
 if($Origin.StartsWith('https://')){
   if([regex]::Matches($updated,'(?m)^SANDBOX_PAYMENTS_ENABLED=[^\r\n]*').Count -eq 1){$updated=[regex]::Replace($updated,'(?m)^SANDBOX_PAYMENTS_ENABLED=[^\r\n]*','SANDBOX_PAYMENTS_ENABLED=false')}
   else {throw 'Expected one SANDBOX_PAYMENTS_ENABLED setting; disable sandbox payments manually.'}
 }
 [IO.File]::WriteAllText($file,$updated,[Text.UTF8Encoding]::new($false))
 docker compose --env-file deploy/.env -f deploy/compose.yml up -d --wait --wait-timeout 240 --no-deps api worker
 if($LASTEXITCODE -ne 0){throw 'API or worker recreation failed. Inspect compose logs.'}
 docker compose --env-file deploy/.env -f deploy/compose.yml restart gateway
 if($LASTEXITCODE -ne 0){throw 'Gateway restart failed.'}
 Write-Host "Configured origin: $Origin"
} finally {Pop-Location}

