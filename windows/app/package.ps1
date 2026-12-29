# Shikigami for Windows as people download it: a zip with the program and a note, and its SHA-256. Nothing signs it, so
# the program can look at on-call and not change it, and it does not look for updates: those need the author's key, which
# never leaves the author's Mac.
#   ./windows/app/package.ps1 -Version 0.27.0 -To <folder>
param([Parameter(Mandatory)][string]$Version, [Parameter(Mandatory)][string]$To)
$ErrorActionPreference = "Stop"
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "not a version: $Version" }
New-Item -ItemType Directory -Force $To | Out-Null
$To = (Resolve-Path $To).Path
$Name = "shikigami-$Version-windows-x64-trial"
$Folder = Join-Path $To $Name
$Config = Join-Path $PWD "app/mygo.json"
$Before = [IO.File]::ReadAllText($Config)
Push-Location app
try {
  $App = $Before | ConvertFrom-Json -AsHashtable
  $App.version = $Version
  $App.Remove("updates")
  [IO.File]::WriteAllText($Config, ($App | ConvertTo-Json -Depth 20))
  go tool mygo build -platform windows/amd64 -skip-installer -o "$To/built"
  if ($LASTEXITCODE) { throw "mygo build failed" }
} finally { [IO.File]::WriteAllText($Config, $Before); Pop-Location }
$Exe = @(Get-ChildItem "$To/built" -Recurse -Filter Shikigami.exe)
if ($Exe.Count -ne 1) { throw "expected one Shikigami.exe, found $($Exe.Count)" }
New-Item -ItemType Directory -Force $Folder | Out-Null
Copy-Item (Join-Path $Exe[0].DirectoryName "*") $Folder -Recurse -Force
$Says = (Get-Item "$Folder/Shikigami.exe").VersionInfo.ProductVersion
if ($Says -notlike "$Version*") { throw "the program says it is $Says, not $Version" }
$Note = [IO.File]::ReadAllText((Join-Path $PSScriptRoot "README.txt")).Replace("VERSION", $Version) -replace "`r?`n", "`r`n"
[IO.File]::WriteAllText("$Folder/README.txt", $Note, [Text.UTF8Encoding]::new($true))
Compress-Archive -Force -Path $Folder -DestinationPath "$To/$Name.zip"
$Hash = (Get-FileHash "$To/$Name.zip" -Algorithm SHA256).Hash.ToLower()
[IO.File]::WriteAllText("$To/$Name.zip.sha256", "$Hash  $Name.zip`n")
Get-ChildItem $Folder, "$To/$Name.zip" | Format-Table Name, Length
$Hash
