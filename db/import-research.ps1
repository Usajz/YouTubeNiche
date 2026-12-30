param(
    [Parameter(Mandatory)]
    [string] $JsonPath,
    [Parameter(Mandatory)]
    [string] $TranscriptPath
)

$ErrorActionPreference = 'Stop'
$previousResearchUrl = $env:RESEARCH_DATABASE_URL
try {
    if (-not $env:RESEARCH_DATABASE_URL -and $env:DATABASE_URL) {
        $env:RESEARCH_DATABASE_URL = $env:DATABASE_URL
    }
    $pipeline = Join-Path $PSScriptRoot '../transkrypcje/pipeline.py'
    python -X utf8 $pipeline import-json $JsonPath --transcript $TranscriptPath
    if ($LASTEXITCODE -ne 0) {
        throw "Import PostgreSQL zakończył się błędem (kod $LASTEXITCODE)."
    }
} finally {
    $env:RESEARCH_DATABASE_URL = $previousResearchUrl
}
