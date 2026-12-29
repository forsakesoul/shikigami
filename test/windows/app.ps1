# Opens the app of this checkout with made-up data on Windows, page by page, and keeps a picture of the screen of each.
# With -Real also with the real service, on standby without a chat app. That installs it: only for a computer that is
# thrown away afterwards. The folder has what build.ps1 made.
# With -Exe it opens that program instead of building one.
#   ./test/windows/app.ps1 -To <folder for the program and the pictures> [-Real <folder>] [-Exe <program>]
param([string]$To, [string]$Real = "", [string]$Exe = "")
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force $To | Out-Null
$To = (Resolve-Path $To).Path
if (!$Exe) {
  $Exe = "$To/Shikigami.exe"
  Push-Location app
  try { go build -trimpath -ldflags "-H windowsgui -s -w" -o $Exe .; if ($LASTEXITCODE) { throw "go build failed" } } finally { Pop-Location }
}
"{0:N1} MB" -f ((Get-Item $Exe).Length / 1MB)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$env:MYGO_LOCALE = "en"
$Failed = @()
$Runs = "home", "daily", "chats", "sessions", "mail", "people", "settings" | ForEach-Object { , @($_, "-demo", "-theme", "light", "-page", $_) }
if ($Real) {
  $Bin = Join-Path $HOME ".local\bin"
  New-Item -ItemType Directory -Force $Bin | Out-Null
  Copy-Item "$Real/shikigami.exe", "$Real/shikigami-service.exe" $Bin
  & "$Bin\shikigami.exe" oncall prepare
  if ($LASTEXITCODE) { throw "prepare failed" }
  $Runs += , @("real-home", "-theme", "light", "-page", "home")
  $Runs += , @("real-settings", "-theme", "light", "-page", "settings")
  # In a home of its own, where a build that is not signed may show notifications too.
  $Runs += , @("real-notice", "-theme", "light", "-page", "settings")
}
foreach ($Run in $Runs) {
  $Page = $Run[0]
  if ($Page -eq "real-notice") {
    $env:SHIKIGAMI_HOME = Join-Path $env:RUNNER_TEMP "try/shikigami"; $env:OCS_HOME = Join-Path $env:RUNNER_TEMP "try/ocs"
    bun -e 'import { Desk } from "./src/platforms/lark/oncall.ts"; new Desk().prepare()'
  }
  $P = Start-Process $Exe -ArgumentList $Run[1..9] -PassThru -RedirectStandardError "$To/$Page.txt"
  Start-Sleep $(if ($Page -like "real-*") { 20 } else { 8 })
  $P.Refresh()
  if ($P.HasExited) { $Failed += "$Page ended with $($P.ExitCode)"; Get-Content "$To/$Page.txt" -Tail 40; continue }
  if ($P.MainWindowHandle -eq 0) { $Failed += "$Page has no window" }
  "$Page window '$($P.MainWindowTitle)' $([int]($P.WorkingSet64 / 1MB)) MB"
  if ($Page -like "real-*") {
    $Child = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$($P.Id)" | Where-Object Name -eq "shikigami.exe")
    if (!$Child) { $Failed += "$Page did not start shikigami"; Get-Content "$To/$Page.txt" -Tail 20 }
    foreach ($C in $Child) { $C.CommandLine; if ((Get-Process -Id $C.ProcessId).MainWindowHandle -ne 0) { $Failed += "$Page opened a console" } }
  }
  if ($Page -eq "real-notice") {
    bun test/windows/notice.ts
    if ($LASTEXITCODE) { $Failed += "no notification"; Get-Content "$To/$Page.txt" -Tail 20 }
    Start-Sleep 1
  }
  $Size = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $Picture = New-Object Drawing.Bitmap $Size.Width, $Size.Height
  $Draw = [Drawing.Graphics]::FromImage($Picture)
  $Draw.CopyFromScreen($Size.Location, [Drawing.Point]::Empty, $Size.Size)
  $Picture.Save("$To/$Page.png")
  $Draw.Dispose(); $Picture.Dispose()
  Stop-Process -Id $P.Id -Force
  $P.WaitForExit()
}
if ($Failed) { throw ($Failed -join "; ") }
