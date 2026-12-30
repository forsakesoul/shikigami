// On-call as a service of the user's own systemd on Linux, where a Mac has a login item. It needs no administrator and runs
// with the user's logins. Where the system ends such services at sign-out, the user is told how to let it go on (lingering).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { Locale } from "../../i18n.ts";

export const UNIT = "shikigami-oncall.service";
const MARK = "# Shikigami oncall";
type Exec = (cmd: string, args: readonly string[]) => { status: number | null; stdout: string };
/** A shell that was not opened by a sign-in may lack the way to the user's systemd. */
function bus(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const dir = "/run/user/" + (process.getuid?.() ?? "");
  return env.XDG_RUNTIME_DIR || !existsSync(dir) ? env : { ...env, XDG_RUNTIME_DIR: dir };
}
const real: Exec = (cmd, args) => { const r = spawnSync(cmd, [...args], { env: bus(process.env), encoding: "utf8", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"] }); return { status: r.status, stdout: r.stdout ?? "" }; };
const ctl = (exec: Exec, ...args: string[]): boolean => exec("systemctl", ["--user", ...args]).status === 0;

export const unitPath = (home = homedir()): string => join(home, ".config", "systemd", "user", UNIT);
/** systemd reads %, and in a command $, as the start of something of its own. */
const quote = (x: string): string => '"' + x.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("%", "%%") + '"';
const word = (x: string): string => quote(x).replaceAll("$", "$$$$");
/** argv: how on-call is started. dir: where it keeps its data. */
export const unitText = (argv: readonly string[], at: { cwd: string; path: string; dir: string }): string => `${MARK}
[Unit]
Description=Shikigami on-call
# After the program was removed there is nothing to start.
ConditionFileIsExecutable=${argv[0]!.replaceAll("%", "%%")}
StartLimitIntervalSec=0

[Service]
ExecStart=${argv.map(word).join(" ")}
WorkingDirectory=${at.cwd.replaceAll("%", "%%")}
Environment=${quote("PATH=" + at.path)} ${quote("SHIKIGAMI_HOME=" + dirname(at.dir))}
Restart=always
RestartSec=5
# A draft that is being written and an update that is under way outlast the receiver.
KillMode=process
StandardOutput=null
StandardError=append:${join(at.dir, "error.log").replaceAll("%", "%%")}

[Install]
WantedBy=default.target
`;
const read = (home?: string): string | null => { try { return readFileSync(unitPath(home), "utf8"); } catch { return null; } };
/** "foreign": a unit of this name that Shikigami did not write. */
export const unitState = (home?: string): "none" | "ours" | "foreign" => { const x = read(home); return x === null ? "none" : x.startsWith(MARK) ? "ours" : "foreign"; };
/** The program that the service starts. */
export function unitProgram(home?: string): string | null {
  const x = read(home), m = x?.startsWith(MARK) ? /^ExecStart="((?:[^"\\]|\\.)*)"/m.exec(x) : null;
  return m ? m[1]!.replace(/\\(.)/g, "$1").replaceAll("%%", "%").replaceAll("$$", "$") : null;
}
/** Does this computer have a systemd for the user? Not in most containers, nor in WSL unless it is switched on. */
export const hasSystemd = (exec: Exec = real): boolean => ctl(exec, "show-environment");
/** One that runs already, or is just starting, goes on. */
export const startUnit = (exec: Exec = real): boolean => ctl(exec, "start", UNIT);
export const stopUnit = (exec: Exec = real): boolean => ctl(exec, "stop", UNIT);
export function installUnit(content: string, home?: string, exec: Exec = real): void {
  const path = unitPath(home);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, { mode: 0o600 });
  if (!ctl(exec, "daemon-reload") || !ctl(exec, "enable", UNIT) || !ctl(exec, "restart", UNIT)) throw Error("systemd did not start " + UNIT + ". See: systemctl --user status " + UNIT);
}
export function removeUnit(home?: string, exec: Exec = real): void {
  ctl(exec, "disable", UNIT);
  rmSync(unitPath(home), { force: true });
  ctl(exec, "daemon-reload");
}
/** Does it go on after the user signs out? Undefined when that cannot be told. */
export function lingers(exec: Exec = real): boolean | undefined {
  const r = exec("loginctl", ["show-user", String(process.getuid?.() ?? ""), "-p", "Linger", "--value"]), x = r.stdout.trim();
  return r.status === 0 && (x === "yes" || x === "no") ? x === "yes" : undefined;
}

export const systemdWords: Record<Locale, { none: string; linger: string }> = {
  en: { none: "On-call needs systemd for your user, and this Linux has none running (in WSL, switch it on in /etc/wsl.conf). Without it, keep this open in a terminal, for example in tmux: shikigami oncall serve", linger: "When you sign out of this computer, on-call may stop with you. To let it go on: loginctl enable-linger" },
  zh: { none: "值班要用当前用户的 systemd，这台 Linux 上没有在运行（WSL 要先在 /etc/wsl.conf 里打开）。没有它也能用：在终端里一直开着 shikigami oncall serve，比如放在 tmux 里", linger: "退出登录后，值班可能会跟着停。想让它继续：loginctl enable-linger" },
  ja: { none: "当番にはユーザーの systemd が必要ですが、この Linux では動いていません（WSL では /etc/wsl.conf で有効にします）。ない場合は、tmux などのターミナルで shikigami oncall serve を開いたままにしてください", linger: "ログアウトすると当番も止まることがあります。続けるには: loginctl enable-linger" },
  es: { none: "La guardia necesita el systemd de tu usuario y en este Linux no está en marcha (en WSL, actívalo en /etc/wsl.conf). Sin él, deja esto abierto en un terminal, por ejemplo en tmux: shikigami oncall serve", linger: "Al cerrar la sesión en este equipo, la guardia puede pararse. Para que siga: loginctl enable-linger" },
};
