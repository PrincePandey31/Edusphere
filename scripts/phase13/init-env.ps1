$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$file=Join-Path $root 'deploy/.env'
if(Test-Path $file){Write-Host 'Existing deploy/.env preserved.';return}
$text=Get-Content (Join-Path $root 'deploy/.env.example') -Raw
foreach($key in @('POSTGRES_PASSWORD','JWT_ACCESS_SECRET','ANALYTICS_INTERNAL_TOKEN','SANDBOX_PAYMENT_SECRET')){
 $bytes=New-Object byte[] 32
 $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
 try{$rng.GetBytes($bytes)}finally{$rng.Dispose()}
 $secret=[BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
 $text=[regex]::Replace($text,"(?m)^$key=[^\r\n]*",("$key=$secret"))
}
[IO.File]::WriteAllText($file,$text,[Text.UTF8Encoding]::new($false))
Write-Host 'Created deploy/.env with independent local secrets.'
