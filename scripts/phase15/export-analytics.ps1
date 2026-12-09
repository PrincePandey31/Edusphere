$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Push-Location $root
try {
 $output=docker compose --env-file deploy/.env -f deploy/compose.yml exec -T analytics python -c 'import json; from app.main import app; print(json.dumps(app.openapi(), indent=2))'
 if($LASTEXITCODE -ne 0){throw 'Could not export analytics contract. Start Docker analytics first.'}
 $text=$output -join "`n"
 $doc=$text | ConvertFrom-Json
 if(!$doc.openapi){throw 'Invalid OpenAPI document'}
 [IO.File]::WriteAllText((Join-Path $root 'docs/api/analytics.openapi.json'),$text+"`n",[Text.UTF8Encoding]::new($false))
 Write-Host 'Exported internal analytics OpenAPI contract.'
} finally {Pop-Location}
