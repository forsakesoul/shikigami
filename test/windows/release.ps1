# Runs install.ps1 of this checkout against files on disk instead of GitHub.
$ErrorActionPreference = "Stop"
function Invoke-WebRequest([Parameter(Position=0)][string]$Uri, [switch]$UseBasicParsing, [string]$OutFile) {
  Copy-Item -LiteralPath (Join-Path $env:SHIKIGAMI_TEST_RELEASE ($Uri -split "/")[-1]) -Destination $OutFile
}
. (Join-Path $PSScriptRoot "..\..\install.ps1")
