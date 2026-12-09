param([string]$BackupDirectory=(Join-Path $HOME 'EduSphere-backups'),[switch]$VerifyRestore)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$tag=[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')+'_'+[guid]::NewGuid().ToString('N').Substring(0,8)
$remote="/tmp/edusphere_$tag.dump"
$testDb='edusphere_restore_'+[guid]::NewGuid().ToString('N').Substring(0,12)
$created=$false
Push-Location $root
try {
 $compose=@('--env-file','deploy/.env','-f','deploy/compose.yml')
 $backupFull=[IO.Path]::GetFullPath($BackupDirectory)
 if($backupFull.TrimEnd('\','/') -ieq $root.TrimEnd('\','/') -or $backupFull.StartsWith($root.TrimEnd('\','/')+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Keep database backups outside the repository.'}
 New-Item -ItemType Directory -Force $backupFull|Out-Null
 $local=Join-Path $backupFull "edusphere_$tag.dump"
 docker compose @compose exec -T postgres pg_dump -U edusphere -d edusphere_db -Fc --no-owner --no-acl -f $remote
 if($LASTEXITCODE -ne 0){throw 'Database dump failed.'}
 docker compose @compose exec -T postgres pg_restore -l $remote | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Archive validation failed.'}
 docker compose @compose cp "postgres:$remote" $local
 if($LASTEXITCODE -ne 0 -or !(Test-Path $local) -or (Get-Item $local).Length -eq 0){throw 'Backup copy failed.'}
 $hash=(Get-FileHash -Algorithm SHA256 $local).Hash
 $remoteHash=docker compose @compose exec -T postgres sha256sum $remote
 if($LASTEXITCODE -ne 0 -or (($remoteHash -split "\s+")[0] -ine $hash)){throw 'Backup checksum mismatch.'}
 $verified=$false
 if($VerifyRestore){
   docker compose @compose exec -T postgres createdb -U edusphere $testDb
   if($LASTEXITCODE -ne 0){throw 'Temporary database creation failed.'};$created=$true
   docker compose @compose exec -T postgres pg_restore -U edusphere -d $testDb --no-owner --no-acl --exit-on-error $remote
   if($LASTEXITCODE -ne 0){throw 'Temporary restore failed.'}
   $query='SELECT count(*) FROM information_schema.tables WHERE table_schema = ''public'';'
   $tables=docker compose @compose exec -T postgres psql -U edusphere -d $testDb -At -v ON_ERROR_STOP=1 -c $query
   if($LASTEXITCODE -ne 0 -or [int]($tables|Select-Object -Last 1) -lt 1){throw 'Restored schema verification failed.'}
   $verified=$true
 }
 $report=[ordered]@{utc=[DateTime]::UtcNow.ToString('o');file=(Split-Path $local -Leaf);bytes=(Get-Item $local).Length;sha256=$hash;archiveValidated=$true;restoreVerified=$verified}
 $report | ConvertTo-Json | Set-Content "$local.json" -Encoding utf8
 $report | ConvertTo-Json
 Write-Host "Backup stored outside repository: $local"
} finally {
 if($created){docker compose @compose exec -T postgres dropdb -U edusphere $testDb; if($LASTEXITCODE -ne 0){Write-Warning "Temporary database cleanup failed: $testDb"}}
 docker compose @compose exec -T postgres rm -f $remote | Out-Null
 Pop-Location
}
