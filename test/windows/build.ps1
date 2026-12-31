# The Windows programs of this checkout, and a second version of them to update to. Into the folder that is given.
param([string]$To, [string]$Next = "")
$ErrorActionPreference = "Stop"
function Invoke-Build([scriptblock]$Command) { & $Command; if ($LASTEXITCODE) { throw "failed: $Command" } }
New-Item -ItemType Directory -Force $To | Out-Null
$To = (Resolve-Path $To).Path
Push-Location windows/service
try { Invoke-Build { go build -trimpath -ldflags "-H windowsgui -s -w" -o "$To/shikigami-service.exe" . } } finally { Pop-Location }
Invoke-Build { bun build --compile --minify --trim --target=bun-windows-x64 src/cli.ts --outfile "$To/shikigami.exe" }
Compress-Archive -Force -Path "$To/shikigami.exe", "$To/shikigami-service.exe" -DestinationPath "$To/old.zip"
if ($Next) {
  $Package = [IO.File]::ReadAllText("$PWD/package.json")
  try {
    [IO.File]::WriteAllText("$PWD/package.json", ($Package -replace '"version": "[^"]+"', ('"version": "' + $Next + '"')))
    New-Item -ItemType Directory -Force "$To/next" | Out-Null
    Invoke-Build { bun build --compile --minify --trim --target=bun-windows-x64 src/cli.ts --outfile "$To/next/shikigami.exe" }
  } finally { [IO.File]::WriteAllText("$PWD/package.json", $Package) }
  Compress-Archive -Force -Path "$To/next/shikigami.exe", "$To/shikigami-service.exe" -DestinationPath "$To/new.zip"
}
# The real program, as the installer gets it.
$Slop = "stop-slop-x86_64-pc-windows-msvc.zip"
foreach ($File in $Slop, "$Slop.sha256") { Invoke-WebRequest "https://github.com/leeguooooo/stop-slop-zh/releases/latest/download/$File" -UseBasicParsing -OutFile "$To/$File" }
Invoke-Build { bun build --compile test/windows/fake-lark.ts --outfile "$To/lark-cli.exe" }
Invoke-Build { bun build --compile test/windows/fake-claude.ts --outfile "$To/claude.exe" }
Invoke-Build { bun build --compile test/windows/fake-ocs.ts --outfile "$To/ocs.exe" }
Invoke-Build { bun build --compile test/windows/fake-replies.ts --outfile "$To/fake-replies.exe" }
