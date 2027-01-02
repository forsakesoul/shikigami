// What going back to a session needs of Windows: which processes there are, and a tab in Windows Terminal to open one in.
import { writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

export interface Proc { pid: number; ppid: number; name: string; line: string }

const LIST = "[Console]::OutputEncoding=[Text.Encoding]::UTF8;@(Get-CimInstance Win32_Process|Select-Object ProcessId,ParentProcessId,Name,CommandLine)|ConvertTo-Json -Compress";
/** Every process with its command line, which is empty for those of others. Null when it cannot be told. It takes about a second. */
export function processes(): Proc[] | null {
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", LIST], { encoding: "utf8", windowsHide: true, timeout: 20_000, maxBuffer: 64 << 20 });
  try {
    const all = JSON.parse(r.stdout) as { ProcessId: number; ParentProcessId: number; Name: string; CommandLine: string | null }[];
    return all.map((p) => ({ pid: p.ProcessId, ppid: p.ParentProcessId, name: p.Name, line: p.CommandLine ?? "" }));
  } catch { return null; }
}

/** The arguments in a command line, by the rules that programs on Windows follow. */
export function split(line: string): string[] {
  const out: string[] = [], blank = (c: string | undefined) => c === " " || c === "\t";
  for (let i = 0; i < line.length;) {
    while (blank(line[i])) i++;
    if (i >= line.length) break;
    let arg = "", quoted = false;
    while (i < line.length && (quoted || !blank(line[i]))) {
      let slashes = 0;
      while (line[i] === "\\") { slashes++; i++; }
      if (line[i] !== '"') {
        arg += "\\".repeat(slashes);
        if (slashes === 0) arg += line[i++]!;
        continue;
      }
      // Before a quotation mark two backslashes are one, and one more takes away its meaning.
      arg += "\\".repeat(slashes >> 1);
      if (slashes % 2 === 1) arg += '"';
      else if (quoted && line[i + 1] === '"') { arg += '"'; i++; }
      else quoted = !quoted;
      i++;
    }
    out.push(arg);
  }
  return out;
}

const HOSTS: Record<string, string> = { "windowsterminal.exe": "Windows Terminal", "code.exe": "VS Code", "cursor.exe": "Cursor", "wezterm-gui.exe": "WezTerm", "alacritty.exe": "Alacritty", "warp.exe": "Warp" };
/** The program whose window a process shows in, "" when that is none we know. */
export function hostOf(pid: number, all: readonly Proc[]): string {
  const by = new Map(all.map((p) => [p.pid, p]));
  for (let at = by.get(pid), n = 0; at !== undefined && n < 20; at = by.get(at.ppid), n++) { const host = HOSTS[at.name.toLowerCase()]; if (host) return host; }
  return "";
}

// PowerShell ends a quotation at a curly mark too.
export const quote = (s: string) => "'" + s.replace(/['\u{2018}-\u{201b}]/gu, (q) => q + q) + "'";
/** A script that goes on with a session. Null when an argument cannot be handed on: Windows PowerShell loses quotes in them. */
export function script(file: string, dir: string, title: string, command: readonly string[], handoff?: string): string | null {
  if (command.some((a) => a.includes('"') || a === "" || /[\r\n]/.test(a) || (/\s/.test(a) && a.endsWith("\\")))) return null;
  // Set-Location normally continues on error. Never start a session in the inherited directory.
  const lines = ["Remove-Item -LiteralPath " + quote(file), "$Host.UI.RawUI.WindowTitle = " + quote(title.replace(/[\r\n\t\x1b\x07]/g, " ")), "Set-Location -LiteralPath " + quote(dir) + " -ErrorAction Stop", "& " + command.map(quote).join(" ")];
  // _open deletes the message when it reads it. Also clean up if we never get that far.
  if (handoff) return ["try {", ...lines, "} catch {", "Remove-Item -LiteralPath " + quote(handoff) + " -Force -ErrorAction SilentlyContinue", "throw", "}", ""].join("\r\n");
  return [...lines, ""].join("\r\n");
}

const starts = (command: string, args: string[]) => spawnSync(command, args, { stdio: "ignore", windowsHide: true, timeout: 20_000 }).status === 0;
/** Starts it in a new tab of Windows Terminal, else in a window of its own. The name of what it opened in, or null. */
export function openTab(file: string, text: string, has: (program: string) => boolean = (p) => Bun.which(p) !== null, start: (command: string, args: string[]) => boolean = starts): string | null {
  writeFileSync(file, "\u{feff}" + text, { mode: 0o600 }); // with its mark: without one it is read in the local code page
  const shell = ["powershell.exe", "-NoLogo", "-ExecutionPolicy", "Bypass", "-File", file];
  // A semicolon would begin another tab.
  if (has("wt.exe") && start("wt.exe", ["-w", "0", "new-tab", ...shell.map((a) => a.replaceAll(";", "\\;"))])) return "Windows Terminal";
  return start("cmd.exe", ["/d", "/c", "start", "Shikigami", ...shell]) ? "PowerShell" : null;
}
