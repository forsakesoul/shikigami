// A session is woken by a reply on Windows: the poller in the background, killed, updated and started at sign-in. With the
// real program; Lark and ocs are made up. Only for a computer that is thrown away afterwards: it adds and removes a start at sign-in.
// bun test/windows/wake.ts <folder with old.zip's programs, next/shikigami.exe, lark-cli.exe, ocs.exe>
import { spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const win = process.platform === "win32", x = win ? ".exe" : "", built = resolve(process.argv[2]!), root = realpathSync.native(mkdtempSync(join(tmpdir(), "式神 wake ")));
const bin = join(root, "bin"), state = join(bin, "state"), exe = join(bin, "shikigami" + x), OWNER = "claude-abcdef12", PEER = "oc_peer0001";
mkdirSync(state, { recursive: true });
for (const f of ["shikigami", "lark-cli"]) copyFileSync(join(built, f + x), join(bin, f + x));
const env: NodeJS.ProcessEnv = { ...process.env, OCS_HOME: join(root, "ocs"), SHIKIGAMI_HOME: join(root, "home"), SHIKIGAMI_LANG: "en", SHIKIGAMI_NO_UPDATE_CHECK: "1", SHIKIGAMI_NO_STATS: "1", OCS_LARK_CLI: join(bin, "lark-cli" + x) };
for (const k of Object.keys(env)) if (/^path$/i.test(k)) delete env[k];
// As Windows spells it.
env[win ? "Path" : "PATH"] = bin + (win ? ";" + process.env.SystemRoot + "\\System32;" + process.env.SystemRoot + "\\System32\\WindowsPowerShell\\v1.0" : ":/usr/bin:/bin");
const run = (...args: string[]) => { const r = spawnSync(exe, ["lark", ...args], { env, encoding: "utf8", cwd: root, timeout: 60_000 }); console.log("> lark", args.join(" "), "=", r.status, (r.stdout + r.stderr).trim().slice(0, 900)); return r; };
const read = (f: string) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
const woken = () => read(join(state, "woken.jsonl")).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { to: string; text: string; window: boolean });
const poller = (): number | undefined => { try { const p = JSON.parse(read(join(root, "ocs", "lark", "poller.json"))).pid as number; process.kill(p, 0); return p; } catch { return undefined; } };
let n = 0;
const reply = (content: string) => appendFileSync(join(state, "chat.jsonl"), JSON.stringify({ message_id: "om_test" + ++n, chat_id: PEER, msg_type: "text", content, create_time: new Date().toLocaleString("sv-SE").slice(0, 16), sender: { id: "ou_peer0001", name: "Nora Ellis", sender_type: "user" } }) + "\n");
const until = async (what: string, ok: () => boolean, ms: number) => { for (const end = Date.now() + ms; !ok(); await Bun.sleep(300)) if (Date.now() > end) { console.log(read(join(root, "ocs", "lark", "poller.log")).slice(-4000)); throw Error("Not in time: " + what); } console.log("ok", what); };
const check = (what: string, ok: boolean, more?: unknown) => { if (!ok) { console.log(more, read(join(root, "ocs", "lark", "poller.log")).slice(-4000)); throw Error("Wrong: " + what); } console.log("ok", what); };
const times = (text: string) => woken().filter((w) => w.text.includes(text)).length;

try {
  if (win) check("without ocs it says what is missing", run("send", "--", "--chat-id", PEER, "--text", "never sent").stderr.includes("ocs is not installed"));
  copyFileSync(join(built, "ocs" + x), join(bin, "ocs" + x));
  check("a message goes out", run("send", "--", "--chat-id", PEER, "--text", "Is the build up?").status === 0);
  await until("the poller runs", () => poller() !== undefined, 20_000);
  // It is killed below while ocs is still at work: the session has the message, and the poller has not noted that.
  const slow = join(state, "slow");
  writeFileSync(slow, "");
  reply("Yes since ten o'clock");
  await until("the reply wakes the session", () => times("since ten") > 0, 60_000);
  check("the right one, without a window", woken()[0]!.to === OWNER && !woken()[0]!.window, woken());

  // It dies, and the next command of a session brings it back. What came meanwhile is told, and nothing twice.
  const first = poller()!;
  process.kill(first, "SIGKILL");
  await until("it is gone", () => poller() === undefined, 10_000);
  unlinkSync(slow);
  reply("And the second one too");
  check("it is started again", run("start").status === 0 && poller() !== undefined && poller() !== first);
  await until("what came meanwhile wakes it", () => times("second one") > 0, 60_000);
  check("the first one was found where ocs keeps it", read(join(root, "ocs", "lark", "poller.log")).includes("from a previous run: it had arrived"));

  if (win) {
    // The number of the old one may be somebody else's by now.
    const at = join(root, "ocs", "lark", "poller.json"), second = poller()!;
    run("stop");
    check("it stops", poller() === undefined);
    const other = Bun.spawn(["ping", "-n", "300", "127.0.0.1"], { stdout: "ignore" });
    writeFileSync(at, JSON.stringify({ pid: other.pid, interval: 15, started: 1 }));
    writeFileSync(at + ".lock", String(other.pid));
    check("another program with its number is not taken for it", run("start").status === 0 && poller() !== other.pid && poller() !== second);
    check("and is left alone", other.exitCode === null);
    other.kill();

    check("start at sign-in", run("autostart", "on").status === 0 && JSON.parse(run("status", "--json").stdout).autostart === "on");
    run("stop");
    const key = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
    const began = spawnSync("powershell", ["-NoProfile", "-Command", "$c = (Get-ItemProperty '" + key + "').'shikigami-lark'; [Console]::OutputEncoding = [Text.Encoding]::UTF8; $c; cmd /c $c"], { env, encoding: "utf8" });
    console.log(began.stdout, began.stderr);
    await until("what Windows runs at sign-in starts it", () => poller() !== undefined, 20_000);
    check("no start at sign-in any more", run("autostart", "off").status === 0 && JSON.parse(run("status", "--json").stdout).autostart === "off");

    // An update puts another program in its place, as the installer does.
    const before = poller()!;
    renameSync(exe, exe + ".old-1");
    copyFileSync(join(built, "next", "shikigami.exe"), exe);
    await until("the poller of the new version takes over", () => poller() !== undefined && poller() !== before, 90_000);
    reply("The third is up");
    await until("and it wakes the session", () => times("third is up") > 0, 60_000);
  }
  await Bun.sleep(20_000);
  check("everything was told once", ["since ten", "second one", ...(win ? ["third is up"] : [])].every((t) => times(t) === 1), woken());
  check("never with a window", woken().every((w) => !w.window));
  console.log("Replies wake sessions" + (win ? " on Windows" : ""));
} finally {
  run("stop");
  if (win) run("autostart", "off");
}
process.exit();
