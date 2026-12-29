# Opens the app of this checkout with made-up data on Windows, page by page, and keeps a picture of the screen of each.
#   ./test/windows/app.ps1 -To <folder for the program and the pictures>
param([string]$To)
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force $To | Out-Null
$To = (Resolve-Path $To).Path
$Exe = "$To/Shikigami.exe"
Push-Location app
try { go build -trimpath -ldflags "-H windowsgui -s -w" -o $Exe .; if ($LASTEXITCODE) { throw "go build failed" } } finally { Pop-Location }
"{0:N1} MB" -f ((Get-Item $Exe).Length / 1MB)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$env:MYGO_LOCALE = "en"
$Failed = @()
foreach ($Page in "home", "daily", "chats", "sessions", "mail", "people", "settings") {
  $P = Start-Process $Exe -ArgumentList "-demo", "-theme", "light", "-page", $Page -PassThru -RedirectStandardError "$To/$Page.txt"
  Start-Sleep 8
  $P.Refresh()
  if ($P.HasExited) { $Failed += "$Page ended with $($P.ExitCode)"; Get-Content "$To/$Page.txt" -Tail 40; continue }
  if ($P.MainWindowHandle -eq 0) { $Failed += "$Page has no window" }
  "$Page window '$($P.MainWindowTitle)' $([int]($P.WorkingSet64 / 1MB)) MB"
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
