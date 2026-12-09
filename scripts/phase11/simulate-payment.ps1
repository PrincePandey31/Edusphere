param([Parameter(Mandatory=$true)][string]$CheckoutId,[Parameter(Mandatory=$true)][int]$AmountPaise,[string]$EventId=([Guid]::NewGuid().ToString()))
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$line=Get-Content (Join-Path $root 'apps/backend/.env') | Where-Object {$_ -match '^SANDBOX_PAYMENT_SECRET='} | Select-Object -First 1
if(-not $line){throw 'Missing sandbox secret'}
$secret=($line -split '=',2)[1].Trim();if($secret.Length -lt 32){throw 'Invalid sandbox secret'}
$timestamp=[DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$event=@{eventId=$EventId;checkoutId=$CheckoutId;amountPaise=$AmountPaise;currency='INR';status='paid';timestamp=$timestamp}
$canonical="$EventId.$CheckoutId.$AmountPaise.INR.paid.$timestamp"
$hmac=New-Object Security.Cryptography.HMACSHA256
try{$hmac.Key=[Text.Encoding]::UTF8.GetBytes($secret);$sig=[BitConverter]::ToString($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes($canonical))).Replace('-','').ToLowerInvariant()}finally{$hmac.Dispose()}
Invoke-RestMethod -Uri 'http://127.0.0.1:5100/api/v1/integrations/sandbox/payment-webhook' -Method Post -Headers @{'X-Sandbox-Signature'=$sig} -ContentType 'application/json' -Body ($event|ConvertTo-Json -Compress)
