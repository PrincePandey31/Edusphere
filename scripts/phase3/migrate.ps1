$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Push-Location $root
try {
    if ($env:DATABASE_URL) { throw 'Unset the shell DATABASE_URL first so Prisma uses the Phase 2 backend .env.' }
    npm run db:validate -w apps/backend
    if ($LASTEXITCODE -ne 0) { throw 'Schema validation failed.' }
    $dir = 'apps/backend/prisma/migrations'
    $existing = @(Get-ChildItem $dir -Directory -Filter '*_learning_data' -ErrorAction SilentlyContinue)
    if ($existing.Count -ne 0) { throw 'Learning migration already exists. Review it; use db:deploy if it already contains the Phase 3 checks.' }
    npm run db:migrate -w apps/backend -- --name learning_data --create-only
    if ($LASTEXITCODE -ne 0) { throw 'Migration creation failed.' }
    $new = @(Get-ChildItem $dir -Directory -Filter '*_learning_data')
    if ($new.Count -ne 1) { throw 'Expected exactly one learning_data migration.' }
    $sql = Join-Path $new[0].FullName 'migration.sql'
    if ((Get-Content $sql -Raw) -notmatch 'CREATE TABLE "lesson_prerequisites"') { throw 'Unexpected migration. Review the SQL before continuing.' }
    $addition = Get-Content (Join-Path $PSScriptRoot 'constraints.sql') -Raw
    [IO.File]::AppendAllText($sql, "`r`n" + $addition, [Text.UTF8Encoding]::new($false))
    Write-Host "Prepared migration: $sql"
    Write-Host 'Review the migration in VS Code before running db:deploy.'
} finally { Pop-Location }
