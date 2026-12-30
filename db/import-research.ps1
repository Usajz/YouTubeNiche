param(
    [Parameter(Mandatory)]
    [string] $JsonPath
)

$ErrorActionPreference = 'Stop'
if (-not $env:DATABASE_URL) {
    throw 'Ustaw zmienną DATABASE_URL z adresem PostgreSQL.'
}

$file = Get-Item -LiteralPath $JsonPath
$utf8 = [System.Text.UTF8Encoding]::new($false, $true)
$json = [System.IO.File]::ReadAllText($file.FullName, $utf8)
$payload = [Convert]::ToBase64String($utf8.GetBytes($json))
$filename = [Convert]::ToBase64String($utf8.GetBytes($file.Name))

@"
\set payload $payload
\set filename $filename
SELECT research.import_json(
    convert_from(decode(:'payload', 'base64'), 'UTF8')::jsonb,
    convert_from(decode(:'filename', 'base64'), 'UTF8')
) AS import_id;
"@ | psql -X -v ON_ERROR_STOP=1 --dbname $env:DATABASE_URL

if ($LASTEXITCODE -ne 0) {
    throw "Import PostgreSQL zakończył się błędem (kod $LASTEXITCODE)."
}
