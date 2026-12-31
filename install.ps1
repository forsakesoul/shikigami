# Shikigami for Windows. Install a verified GitHub release without a token.
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
# Use framework APIs in both Windows PowerShell and PowerShell 7, even when
# running as a child of a shell with a different PSModulePath.
function Get-ShikiArchiveHash([string]$Path) {
  $Stream = [IO.File]::OpenRead($Path)
  $Hasher = [Security.Cryptography.SHA256]::Create()
  try { return [BitConverter]::ToString($Hasher.ComputeHash($Stream)).Replace("-", "").ToLowerInvariant() }
  finally { $Hasher.Dispose(); $Stream.Dispose() }
}
function Expand-ShikiBinary([string]$Path, [string]$Name, [string]$Destination) {
  if (-not ("System.IO.Compression.ZipFile" -as [type])) {
    [void][Reflection.Assembly]::LoadWithPartialName("System.IO.Compression.FileSystem")
  }
  $ZipFile = [IO.Compression.ZipFile]::OpenRead($Path)
  try {
    $Entry = $ZipFile.GetEntry($Name)
    if (!$Entry) { return $false }
    [IO.Compression.ZipFileExtensions]::ExtractToFile($Entry, $Destination, $false)
    return $true
  } finally { $ZipFile.Dispose() }
}
# Virus scanners hold a program for a moment after it was written or first run.
function Move-ShikiFile([string]$From, [string]$To) {
  for ($Left = 40; ; $Left--) {
    try { Move-Item -LiteralPath $From -Destination $To -ErrorAction Stop; return } catch {
      if ($Left -le 0) { throw }
      Start-Sleep -Milliseconds 500
    }
  }
}
# Windows does not overwrite a program that runs, but lets it be renamed.
function Set-ShikiBinary([string]$New, [string]$Target) {
  $Backup = "$Target.old-$([guid]::NewGuid())"
  if (Test-Path -LiteralPath $Target) { Move-ShikiFile $Target $Backup }
  try { Move-ShikiFile $New $Target } catch {
    if (Test-Path -LiteralPath $Backup) { Move-ShikiFile $Backup $Target }
    throw
  }
}

# Chinese replies are checked with stop-slop, and wait for the user without it. It comes along unless there is one already.
function Add-ShikiStopSlop([string]$Dir, [string]$Temp) {
  if ((Test-Path -LiteralPath (Join-Path $Dir "stop-slop.exe")) -or (Get-Command "stop-slop.exe" -CommandType Application -ErrorAction SilentlyContinue)) { return }
  try {
    $Url = "https://github.com/leeguooooo/stop-slop-zh/releases/latest/download/stop-slop-x86_64-pc-windows-msvc.zip"
    $Zip = Join-Path $Temp "stop-slop.zip"
    Invoke-WebRequest $Url -UseBasicParsing -OutFile $Zip
    Invoke-WebRequest "$Url.sha256" -UseBasicParsing -OutFile "$Zip.sha256"
    if ((Get-ShikiArchiveHash $Zip) -ne ((Get-Content "$Zip.sha256" -Raw).Trim() -split "\s+")[0]) { throw "Invalid stop-slop checksum" }
    $Binary = Join-Path $Temp "stop-slop.exe"
    if (!(Expand-ShikiBinary $Zip "stop-slop.exe" $Binary)) { throw "Missing stop-slop.exe in archive" }
    Move-ShikiFile $Binary (Join-Path $Dir "stop-slop.exe")
    Write-Host "Installed stop-slop, which checks Chinese replies"
  } catch { Write-Host "stop-slop was not installed ($($_.Exception.Message)). Chinese replies wait for you until it is there: run this installer again" }
}

$Repo = "leeguooooo/shikigami"
if ($env:PROCESSOR_ARCHITECTURE -notin @("AMD64", "ARM64")) { throw "64-bit Windows required" }
$Dir = if ($env:SHIKIGAMI_INSTALL_DIR) { $env:SHIKIGAMI_INSTALL_DIR } else { Join-Path $HOME ".local\bin" }
$Tag = $env:SHIKIGAMI_VERSION
if (!$Tag -or $Tag -eq "latest") {
  $Request = [Net.HttpWebRequest]::Create("https://github.com/$Repo/releases/latest")
  $Request.Method = "HEAD"
  $Request.AllowAutoRedirect = $false
  $Response = $Request.GetResponse()
  try { $Location = $Response.Headers["Location"] } finally { $Response.Close() }
  $Prefix = "https://github.com/$Repo/releases/tag/"
  if (!$Location -or !$Location.StartsWith($Prefix)) { throw "Invalid Shikigami release location" }
  $Tag = $Location.Substring($Prefix.Length)
}
if ($Tag -cnotmatch '^v[0-9]+\.[0-9]+\.[0-9]+$') { throw "Invalid stable release" }
$Url = "https://github.com/$Repo/releases/download/$Tag/shikigami-windows-x64.zip"
$Temp = Join-Path ([IO.Path]::GetTempPath()) ("shiki-" + [guid]::NewGuid())
New-Item -ItemType Directory $Temp | Out-Null
try {
  $Zip = Join-Path $Temp "shikigami.zip"
  try {
    Invoke-WebRequest $Url -UseBasicParsing -OutFile $Zip
    Invoke-WebRequest "$Url.sha256" -UseBasicParsing -OutFile "$Zip.sha256"
  } catch { throw "Shikigami $Tag could not be downloaded; it may have been taken back. Nothing was changed. ($($_.Exception.Message))" }
  $Expected = ((Get-Content "$Zip.sha256" -Raw).Trim() -split "\s+")[0]
  if ((Get-ShikiArchiveHash $Zip) -ne $Expected) { throw "Invalid Shikigami checksum" }
  $Binary = Join-Path $Temp "shikigami.exe"
  if (!(Expand-ShikiBinary $Zip "shikigami.exe" $Binary)) { throw "Missing shikigami.exe in archive" }
  # Releases before on-call came to Windows have none.
  $Service = Join-Path $Temp "shikigami-service.exe"
  $HasService = Expand-ShikiBinary $Zip "shikigami-service.exe" $Service
  $Version = & $Binary --version
  if ($LASTEXITCODE -ne 0 -or $Version -ne "shikigami $($Tag.Substring(1))") { throw "Version mismatch" }
  New-Item -ItemType Directory -Path $Dir -Force | Out-Null
  $Target = Join-Path $Dir "shikigami.exe"
  $Upgrading = Test-Path -LiteralPath $Target
  if ($HasService) { Set-ShikiBinary $Service (Join-Path $Dir "shikigami-service.exe") }
  Set-ShikiBinary $Binary $Target
  Add-ShikiStopSlop $Dir $Temp
  if ($Upgrading -and $env:SHIKIGAMI_REFRESH -ne "0") {
    $Quiet = $env:SHIKIGAMI_NO_UPDATE_CHECK
    $env:SHIKIGAMI_NO_UPDATE_CHECK = "1"
    & $Target lark _refresh
    if ($LASTEXITCODE -ne 0) { Write-Host "Installed. Check on-call with shikigami oncall status" }
    $env:SHIKIGAMI_NO_UPDATE_CHECK = $Quiet
    $global:LASTEXITCODE = 0
  }
  # Old programs that still run, such as the one that installs this update, go with the next one.
  Get-ChildItem -LiteralPath $Dir -Filter "shikigami*.exe.old-*" | Remove-Item -Force -ErrorAction SilentlyContinue
  $UserPath = [string][Environment]::GetEnvironmentVariable("Path", "User")
  if (($UserPath -split ";") -notcontains $Dir) {
    [Environment]::SetEnvironmentVariable("Path", (($UserPath.TrimEnd(";") + ";" + $Dir).TrimStart(";")), "User")
  }
  Write-Host "Installed $Version in $Dir"
  if ($env:SHIKIGAMI_INSTALL_SKILL -ne "0") {
    & $Target skill install
    if ($LASTEXITCODE -ne 0) { Write-Host "The skill was not installed. Try again: shikigami skill install" }
    $global:LASTEXITCODE = 0
  }
  # Whether the user is fine with the anonymous count. It asks only a person at a console, for 30 seconds at most; no answer is no.
  if (!$env:CI) { & $Target stats ask; $global:LASTEXITCODE = 0 }
} finally { Remove-Item -LiteralPath $Temp -Force -Recurse -ErrorAction SilentlyContinue }
