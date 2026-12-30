# Somebody who is no administrator installs on-call. Only for a computer that is thrown away afterwards: it adds a user.
param([string]$Built)
$ErrorActionPreference = "Stop"
$Name = "shikitest"; $Root = "C:\shikitest"
# Without developer mode, which GitHub's computers have on: this user cannot link files, so Codex needs a login of its own.
Set-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock" AllowDevelopmentWithoutDevLicense 0 -ErrorAction SilentlyContinue
$Password = "Aa1!" + [guid]::NewGuid().ToString("N").Substring(0, 16)
New-LocalUser $Name -Password (ConvertTo-SecureString $Password -AsPlainText -Force) | Out-Null
Add-LocalGroupMember -SID S-1-5-32-545 -Member $Name
New-Item -ItemType Directory "$Root\state" -Force | Out-Null
New-Item -ItemType Directory "$Root\codex" -Force | Out-Null
'{"OPENAI_API_KEY":"sk-made-up"}' | Set-Content -Encoding ascii "$Root\codex\auth.json"
Copy-Item "$Built\claude.exe" "$Root\codex.exe" # found, and only asked to sign in
Copy-Item "$Built\shikigami.exe", "$Built\shikigami-service.exe", "$Built\lark-cli.exe" $Root
'{"message_id":"om_1","chat_id":"oc_self0001","msg_type":"text","content":"a note","create_time":"2026-12-29 09:00","sender":{"id":"ou_owner0001","name":"Me","sender_type":"user"}}' | Set-Content -Encoding ascii "$Root\state\self.jsonl"
@"
@echo off
set PATH=$Root;%SystemRoot%\System32
set SHIKIGAMI_HOME=$Root\home
set SHIKIGAMI_LANG=en
set CODEX_HOME=$Root\codex
set CI=
set USERNAME=$Name
cd /d $Root
whoami /groups | findstr S-1-5-32-544 && echo ADMINISTRATOR
shikigami.exe lark oncall install
echo install=%ERRORLEVEL%
"@ | Set-Content -Encoding ascii "$Root\try.cmd"
icacls $Root /grant "${Name}:(OI)(CI)M" /Q | Out-Null
$Who = New-Object Management.Automation.PSCredential("$env:COMPUTERNAME\$Name", (ConvertTo-SecureString $Password -AsPlainText -Force))
Start-Process cmd.exe -ArgumentList "/c $Root\try.cmd > $Root\log.txt 2>&1" -Credential $Who -LoadUserProfile -WorkingDirectory $Root -Wait
$Log = Get-Content -Raw "$Root\log.txt"; $Log
$Task = Get-ScheduledTask -TaskName "Shikigami on-call*"
$Task | Format-List TaskName, State; $Task.Triggers | ForEach-Object { $_.CimClass.CimClassName }; $Task.Principal | Format-List UserId, LogonType, RunLevel
if ($Log -notmatch "install=0") { throw "Not installed" }
if ($Log -notmatch [regex]::Escape("`$env:CODEX_HOME='$Root\home\oncall\codex'; & '$Root\codex.exe' login")) { throw "Codex is not offered" }
if ($Log -match "ADMINISTRATOR") { throw "The user is an administrator" }
if ($Task.Principal.UserId -notmatch $Name) { throw "The task belongs to somebody else" }
if ("$($Task.Triggers | ForEach-Object { $_.CimClass.CimClassName })" -notmatch "Logon") { throw "It does not start at sign-in" }
schtasks /Query /TN $Task.TaskName /V /FO LIST | Select-String "^(Status|Last Run Time|Last Result)"
Get-Process shikigami* | Format-Table Id, Name
