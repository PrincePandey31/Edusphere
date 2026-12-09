param([switch]$RetryFailed)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Push-Location (Join-Path $root 'apps/backend')
try {
 if($RetryFailed){npm exec -- tsx src/modules/integrations/worker.ts --retry-failed}
 else{npm exec -- tsx src/modules/integrations/worker.ts}
 if($LASTEXITCODE -ne 0){throw 'Worker failed'}
}finally{Pop-Location}
