$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$results=[System.Collections.Generic.List[object]]::new()
function Run-Check([string]$name,[scriptblock]$command){
    $timer=[Diagnostics.Stopwatch]::StartNew()
    $code=1
    try { & $command | Out-Host; $code=$LASTEXITCODE } catch { Write-Warning "Check failed: $name"; $code=1 }
    $timer.Stop()
    $results.Add([pscustomobject]@{check=$name;status=if($code -eq 0){'PASS'}else{'FAIL'};exitCode=$code;seconds=[math]::Round($timer.Elapsed.TotalSeconds,2)})
}
Push-Location $root
try {
    Run-Check 'backend build' { npm run build -w apps/backend }
    Run-Check 'backend default tests' { npm run test -w apps/backend }
    Run-Check 'frontend typecheck' { npm run typecheck -w apps/frontend }
    Run-Check 'frontend unit tests' { npm run test -w apps/frontend }
    Run-Check 'frontend production build' { npm run build -w apps/frontend }
    Run-Check 'Python tests and golden evaluation' { Push-Location services/learning-analytics; try { & .\.venv\Scripts\python.exe -m pytest -q } finally { Pop-Location } }
    foreach($phase in 3..12){
        $path=".\scripts\phase$phase\test-isolated.ps1"
        Run-Check "Phase $phase isolated integration tests" { powershell -NoProfile -ExecutionPolicy Bypass -File $path }
    }
} finally {
    $dir=Join-Path $root 'docs/evidence/phase12'
    New-Item -ItemType Directory -Force $dir | Out-Null
    $results | ConvertTo-Json -Depth 4 | Set-Content (Join-Path $dir 'regression-summary.json') -Encoding utf8
    $results | Format-Table -AutoSize | Out-Host
    Pop-Location
}
if($results | Where-Object {$_.status -eq 'FAIL'}){throw 'Regression failures detected. Review failed checks before committing.'}
