param([switch]$Stop)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')

$postgresBin = $env:RECORD_POSTGRES_BIN
if (!$postgresBin) {
    $postgresBin = Join-Path $env:ProgramFiles 'PostgreSQL\17\bin'
}
$pgCtl = Join-Path $postgresBin 'pg_ctl.exe'
if (!(Test-Path -LiteralPath $pgCtl)) {
    throw 'PostgreSQL 17 was not found. Set RECORD_POSTGRES_BIN to its bin folder.'
}

$data = '.local/postgres'
$log = '.local/postgres.log'
$port = 55432

if ($Stop) {
    & $pgCtl -D $data stop -m fast -w
    exit $LASTEXITCODE
}

if (!(Test-Path -LiteralPath "$data/PG_VERSION")) {
    if (Test-Path -LiteralPath '.env') {
        throw 'A .env file already exists. For a configured database run npm run db:setup.'
    }

    New-Item -ItemType Directory -Path '.local' -Force | Out-Null
    $password = [Guid]::NewGuid().ToString('N')
    $secret = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
    $passwordFile = Join-Path '.local' ([IO.Path]::GetRandomFileName())
    [IO.File]::WriteAllText((Join-Path (Get-Location).Path $passwordFile), $password)

    try {
        $initdb = Join-Path $postgresBin 'initdb.exe'
        & $initdb -D $data -U record_app -A scram-sha-256 -E UTF8 --locale=C "--pwfile=$passwordFile"
        if ($LASTEXITCODE -ne 0) { throw 'Could not initialize the local database.' }
    } finally {
        Remove-Item -LiteralPath $passwordFile
    }

    $envFile = @(
        "DATABASE_URL=postgresql://record_app:${password}@127.0.0.1:$port/postgres"
        "AUTH_CODE_SECRET=$secret"
        'EXPO_NO_TELEMETRY=1'
    )
    Set-Content -LiteralPath '.env' -Value $envFile -Encoding Ascii
}

if (Test-Path -LiteralPath "$data/postmaster.pid") {
    & (Join-Path $postgresBin 'pg_isready.exe') -h 127.0.0.1 -p $port -t 2 | Out-Null
    if ($LASTEXITCODE -eq 0) { exit 0 }
}

& $pgCtl -D $data -l $log -o "-h 127.0.0.1 -p $port" -w start
exit $LASTEXITCODE
