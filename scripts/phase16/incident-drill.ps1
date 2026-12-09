param([switch]$IncludeBackup)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$ps = (Get-Process -Id $PID).Path
$results = [System.Collections.Generic.List[object]]::new()
function Run-Check([string]$name,[scriptblock]$command){
    $start = [DateTime]::UtcNow
    $code = 1
    try {
        & $command
        $code = $LASTEXITCODE
    } catch { Write-Warning "Failed: $name"; $code = 1 }
    $results.Add([pscustomobject]@{scenario=$name;startedUtc=$start.ToString('o');endedUtc=[DateTime]::UtcNow.ToString('o');status=if($code -eq 0){'PASS'}else{'FAIL'};exitCode=$code})
}
Push-Location $root
try {
    Run-Check 'AI outage, containment and recovery' { & $ps -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase16\test-isolated.ps1 }
    Run-Check 'Video authorization and duplicate external events' { & $ps -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase11\test-isolated.ps1 }
    Run-Check 'Progress, grades, attempts and certificate integrity' { & $ps -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase12\test-isolated.ps1 }
    Run-Check 'Python provider incident and golden evaluations' {
        Push-Location services/learning-analytics
        try { & .\.venv\Scripts\python.exe -m pytest tests/test_phase16_incident.py tests/test_phase12_eval.py -v }
        finally { Pop-Location }
    }
    Run-Check 'API contract' { node scripts/phase15/check-contract.mjs }
    if($IncludeBackup){
        Run-Check 'Database dump and temporary restore' { & $ps -NoProfile -ExecutionPolicy Bypass -File .\scripts\phase14\backup.ps1 -VerifyRestore }
    }
} finally {
    $dir = Join-Path $root 'docs/evidence/phase16'
    New-Item -ItemType Directory -Force $dir | Out-Null
    $report = [ordered]@{utc=[DateTime]::UtcNow.ToString('o');backupRequested=[bool]$IncludeBackup;results=@($results.ToArray())}
    $report | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $dir 'incident-summary.json') -Encoding utf8
    $results | Format-Table -AutoSize | Out-Host
    Pop-Location
}
if($results | Where-Object {$_.status -eq 'FAIL'}){throw 'Incident drill failed. Investigate before declaring completion.'}
