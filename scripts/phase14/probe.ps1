param([string]$Origin='http://localhost:8085',[ValidateRange(1,1000)][int]$Samples=1,[ValidateRange(5,3600)][int]$IntervalSeconds=30)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$Origin=$Origin.TrimEnd('/')
if($Origin -notmatch '^https://[a-z0-9-]+\.trycloudflare\.com$' -and $Origin -ne 'http://localhost:8085'){throw 'Expected local gateway or exact HTTPS Quick Tunnel URL.'}
$dir=Join-Path $root 'docs/evidence/phase14'
New-Item -ItemType Directory -Force $dir|Out-Null
$file=Join-Path $dir 'health-samples.jsonl'
$failed=$false
for($i=0;$i -lt $Samples;$i++){
 foreach($path in @('/','/health','/ready')){
  $watch=[Diagnostics.Stopwatch]::StartNew();$status=0;$ok=$false
  try {
   $r=Invoke-WebRequest "$Origin$path" -UseBasicParsing -TimeoutSec 15 -MaximumRedirection 5
   $status=[int]$r.StatusCode
   if($path -eq '/ready'){$data=$r.Content|ConvertFrom-Json;$ok=($status -eq 200 -and $data.status -eq 'ready' -and $data.database -eq $true -and $data.redis -eq $true)}
   elseif($path -eq '/health'){$null=$r.Content|ConvertFrom-Json;$ok=($status -eq 200)}
   else{$ok=($status -eq 200)}
  }catch{if($_.Exception.Response){$status=[int]$_.Exception.Response.StatusCode}}
  $watch.Stop();if(!$ok){$failed=$true}
  $record=[ordered]@{utc=[DateTime]::UtcNow.ToString('o');target=if($Origin.StartsWith('https://')){'https-demo'}else{'local'};path=$path;httpStatus=$status;ok=$ok;milliseconds=$watch.ElapsedMilliseconds}
  $json=$record|ConvertTo-Json -Compress
  Add-Content $file $json -Encoding utf8
  Write-Host $json
 }
 if($i+1 -lt $Samples){Start-Sleep -Seconds $IntervalSeconds}
}
if($failed){throw 'One or more health checks failed. Protected tunnels require browser authentication; use local probes for those.'}
