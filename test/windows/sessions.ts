// Opens a closed session on Windows in a real terminal, finds it running, does not open it twice, closes it, and opens it
// again with the options it had. Claude Code is made up. Only for a computer that is thrown away afterwards: it changes the
// user's PATH. bun test/windows/sessions.ts <folder for a picture>
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { running, Sessions, systemDeps } from "../../src/sessions/index.ts";
import { startOf } from "../../src/platforms/lark/reopen.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "式神 sessions "))), claude = join(root, ".claude"), dir = join(root, "it's a 项目; one"), id = "12222222-2222-4222-8222-222222222222";
const talks = join(claude, "projects", dir.replace(/[^a-zA-Z0-9]/g, "-"));
for (const d of [dir, talks, join(root, "home")]) mkdirSync(d, { recursive: true });
const ps = (s: string, env: Record<string, string> = {}) => spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", s], { env: { ...process.env, ...env }, encoding: "utf8" });
const built = spawnSync("bun", ["build", "--compile", "test/windows/fake-session.ts", "--outfile", join(root, "claude.exe")], { encoding: "utf8" });
if (built.status !== 0) throw Error(built.stderr);
const line = (type: string, content: string) => JSON.stringify({ type, message: { role: type, content }, timestamp: new Date().toISOString(), cwd: dir, entrypoint: "cli", origin: { kind: "human" }, promptSource: "typed" }) + "\n";
writeFileSync(join(talks, id + ".jsonl"), line("user", "Fix the login") + line("user", "Once more"));

const was = ps("[Environment]::GetEnvironmentVariable('Path','User')").stdout.trim();
const setPath = (v: string) => ps("[Environment]::SetEnvironmentVariable('Path',$env:V,'User')", { V: v });
setPath(root + ";" + was);
process.env.PATH = root + ";" + process.env.PATH;
const env = { ...process.env, OCS_HOME: join(root, "ocs") }, sys = systemDeps(env), deps = { ...sys, windows: { ...sys.windows!, self: [process.execPath, resolve("src/cli.ts")] }, start: (pid: number) => startOf(pid, undefined, root), roots: { claude, codex: join(root, "none"), db: join(root, "home", "sessions.sqlite") } };
const check = (what: string, ok: boolean, more?: unknown) => { if (!ok) { console.log(more); throw Error("Wrong: " + what); } console.log("ok", what); };
const note = join(root, "started.json"), started = async () => {
  for (let i = 0; i < 120; i++) { if (existsSync(note)) { await Bun.sleep(300); const x = JSON.parse(readFileSync(note, "utf8")); rmSync(note); return x as { args: string[]; cwd: string; tty: boolean }; } await Bun.sleep(500); }
  throw Error("Not in time: the session");
};
try {
  const s = new Sessions(deps), got = await s.open(id), first = await started();
  check("a closed one opens", got.how === "resumed", got);
  check("in its directory, as the same conversation, in a terminal", first.cwd === dir && first.args.join(" ") === "--resume " + id && first.tty, first);
  check("the script is gone", !readdirSync(join(root, "home")).some((f) => f.endsWith(".ps1")));
  const at = Date.now(), live = running(deps), ms = Date.now() - at, again = Date.now(); running(deps);
  check("it is found running", live.length === 1 && live[0]!.id === id, live);
  console.log("in", JSON.stringify(live[0]!.host), "asked in", ms, "ms, then in", Date.now() - again, "ms");
  const twice = await s.open(id);
  check("it is not opened twice", twice.how === "elsewhere" && !existsSync(note), twice);
  if (process.argv[2]) ps("Add-Type -AssemblyName System.Windows.Forms,System.Drawing;$b=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$p=New-Object Drawing.Bitmap $b.Width,$b.Height;$g=[Drawing.Graphics]::FromImage($p);$g.CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size);$p.Save($env:TO)", { TO: resolve(process.argv[2], "session.png") });
  await s.close(id);
  check("closed", running(deps).length === 0);
  // The lock that keeps two openers apart holds for two minutes.
  for (const f of readdirSync(join(root, "ocs"), { recursive: true }) as string[]) if (f.endsWith(".lock")) rmSync(join(root, "ocs", f));
  const back = await s.open(id), second = await started();
  check("it opens again after it was closed", back.how === "resumed" && second.args.at(-1) === id && back.plain === undefined, { back, second });
  await s.close(id);
  // A new one begins with a message of several lines, with quotes and Chinese in it.
  const said = '微信群「一起」 is yours: say "it\'s \\"done\\"" & $(calc) %PATH% ;\n\nRead first.\\', fresh = "22222222-2222-4222-8222-222222222222";
  const where = await s.start(fresh, "Owen; 群", ["claude", "--resume", fresh, said], dir), third = await started();
  check("a new one opens with its first message, to the letter", where !== null && third.args.at(-1) === said && third.args.length === 3 && third.cwd === dir && third.tty, { where, third });
  check("nothing of the message stays behind", !readdirSync(join(root, "home")).some((f) => /\.(ps1|json)$/.test(f)));
  console.log("Sessions work on Windows");
} finally {
  setPath(was);
  for (const p of running(deps)) try { process.kill(p.pid, "SIGKILL"); } catch { /* gone */ }
}
process.exit();
