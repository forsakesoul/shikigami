// On-call on Windows from the installation to the removal, with the real programs, the real Task Scheduler and the real
// installer. Lark, the AI and the release are made up. Only for a computer that is thrown away afterwards: it changes the
// user's environment. bun test/windows/oncall.ts <folder with old.zip, new.zip, stop-slop's zip, lark-cli.exe, claude.exe> <new version>
import { Database } from "bun:sqlite";
import { spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { version } from "../../package.json";
import { larkChildEnv, larkCliPath, larkExtPath } from "../../src/platforms/lark/chat.ts";
import { taskName } from "../../src/platforms/lark/oncall-task.ts";

const built = resolve(process.argv[2]!), next = process.argv[3]!, root = realpathSync.native(mkdtempSync(join(tmpdir(), "式神 on-call ")));
const bin = join(root, "bin"), tools = join(root, "tools"), state = join(tools, "state"), home = join(root, "home"), exe = join(bin, "shikigami.exe"), releases = join(root, "releases");
for (const d of [bin, state, home, releases]) mkdirSync(d, { recursive: true });
for (const f of ["lark-cli.exe", "claude.exe"]) copyFileSync(join(built, f), join(tools, f));

const slop = "stop-slop-x86_64-pc-windows-msvc.zip";
let latest = version;
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => Response.json({ tag_name: "v" + latest }) });
const shared: Record<string, string> = { SHIKIGAMI_LANG: "en", SHIKIGAMI_UPGRADE_LATEST_URL: server.url.href, SHIKIGAMI_UPGRADE_INSTALLER: resolve("test/windows/release.ps1"), SHIKIGAMI_TEST_RELEASE: releases, SHIKIGAMI_INSTALL_SKILL: "0" };
const { CI: _, ...outer } = process.env;
const env = { ...outer, ...shared, SHIKIGAMI_HOME: home, PATH: tools + ";" + process.env.PATH, SHIKIGAMI_INSTALL_DIR: bin };
delete (env as Record<string, unknown>).Path;
const ps = (script: string, more: Record<string, string> = {}) => spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { env: { ...env, ...more }, encoding: "utf8" });
const run = (...args: string[]) => { const r = spawnSync(exe, args, { env, encoding: "utf8", cwd: root }); console.log("> shikigami", args.join(" "), "=", r.status, (r.stdout + r.stderr).trim().slice(0, 600)); return r; };
const release = (zip: string, v: string) => {
  const to = join(releases, "shikigami-windows-x64.zip");
  copyFileSync(join(built, zip), to);
  writeFileSync(to + ".sha256", new Bun.CryptoHasher("sha256").update(readFileSync(to)).digest("hex") + "  shikigami-windows-x64.zip");
  latest = v;
};
/** Processes of this test: id, parent, name and command line. */
const processes = (): { ProcessId: number; ParentProcessId: number; Name: string; CommandLine: string }[] => {
  const r = ps("@(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($env:ROOT) } | Select-Object ProcessId,ParentProcessId,Name,CommandLine) | ConvertTo-Json -Compress", { ROOT: root });
  const x = JSON.parse(r.stdout.trim() || "[]"); return Array.isArray(x) ? x : [x];
};
const local = <T>(k: string): T | null => { const db = new Database(join(home, "oncall", "desk.sqlite"), { readonly: true }); try { db.exec("pragma busy_timeout=5000"); return JSON.parse((db.query("select v from local where k=?").get(k) as { v: string } | null)?.v ?? "null"); } finally { db.close(); } };
const read = (f: string) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
const chat = () => read(join(state, "chat.jsonl")).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
const sent = () => chat().filter((m) => m.sender.id === "ou_owner0001").map((m) => m.content as string);
let n = 0;
const line = (file: string, chatId: string, who: string, name: string, content: string) => appendFileSync(join(state, file), JSON.stringify({ message_id: "om_test" + ++n, chat_id: chatId, msg_type: "text", content, create_time: new Date().toLocaleString("sv-SE").slice(0, 16), sender: { id: who, name, sender_type: "user" } }) + "\n");
const ask = (text: string) => line("chat.jsonl", "oc_peer0001", "ou_peer0001", "Nora Ellis", text);
const until = async (what: string, ok: () => boolean, ms: number) => {
  for (const end = Date.now() + ms; ; await Bun.sleep(500)) {
    let good = false; try { good = ok(); } catch { /* being written */ }
    if (good) return;
    if (Date.now() > end) throw Error("Not in time: " + what);
  }
};
const check = (what: string, ok: boolean) => { if (!ok) throw Error("Wrong: " + what); console.log("ok", what); };
const serving = () => processes().filter((p) => /lark oncall serve/.test(p.CommandLine));
const setUser = (k: string, v: string | null) => ps("[Environment]::SetEnvironmentVariable($env:K, $(if ($env:V) { $env:V } else { $null }), 'User')", { K: k, V: v ?? "" });

try {
  const mixed = { Path: bin + ";" + tools };
  const cli = join(tools, "lark-cli.exe");
  check("find Lark with only Path", larkCliPath(mixed) === cli);
  const child = larkChildEnv(cli, mixed);
  check("one child PATH keeps both directories", child.Path === undefined && child.PATH?.startsWith(mixed.Path + ";") === true);
  const ext = join(root, "lark-use.exe");
  writeFileSync(ext, "fixture for path lookup only");
  check("find the optional external sender with only Path", larkExtPath({ Path: root }) === ext);
  const wrapper = join(root, "wrapper.txt");
  writeFileSync(wrapper, "not an executable");
  check("explicit configuration must be native", larkExtPath({ Path: root, OCS_LARK_EXT: wrapper }) === null);
  release("old.zip", version);
  // Not what its checksum says: left out, and Shikigami is installed all the same.
  copyFileSync(join(built, slop), join(releases, slop));
  writeFileSync(join(releases, slop + ".sha256"), "0".repeat(64) + " *" + slop);
  const installer = ps("& " + "'" + shared.SHIKIGAMI_UPGRADE_INSTALLER + "'", { SHIKIGAMI_VERSION: "v" + version });
  console.log(installer.stdout, installer.stderr);
  check("the installer puts both programs there", ["shikigami.exe", "shikigami-service.exe"].every((f) => existsSync(join(bin, f))));
  check("a wrong stop-slop is not installed, and that is said", !existsSync(join(bin, "stop-slop.exe")) && installer.stdout.includes("stop-slop was not installed (Invalid stop-slop checksum)"));
  // A task gets the user's environment, not that of whoever registers it.
  for (const [k, v] of Object.entries(shared)) setUser(k, v);

  line("self.jsonl", "oc_self0001", "ou_owner0001", "Me", "a note");
  // Without Lark first, then Lark is connected.
  check("prepare", run("lark", "oncall", "prepare").status === 0);
  await until("the receiver runs without Lark", () => !!local("lastPoll") && serving().some((p) => p.ProcessId === local<number>("pid")), 60_000);
  check("no account and no fault", !local("plan") && !local("error"));
  const alone = local<number>("pid"), installed = Date.now();
  check("install", run("lark", "oncall", "install").status === 0);
  await until("the receiver looks for messages", () => { const pid = local<number>("pid"); return !!pid && pid !== alone && serving().some((p) => p.ProcessId === pid) && local<number>("lastPoll")! > installed; }, 60_000);
  const first = serving();
  check("one receiver", first.length === 1);
  check("started by the service", processes().some((p) => p.Name === "shikigami-service.exe" && p.ProcessId === first[0]!.ParentProcessId));
  check("without a window", ps("(Get-Process shikigami,shikigami-service -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Measure-Object).Count").stdout.trim() === "0");
  check("cover all", run("lark", "oncall", "cover all").status === 0);
  await Bun.sleep(1500);

  ask("Is the build on the test server?");
  await until("a reply", () => sent().length === 1, 120_000);
  check("the reply is the draft", sent()[0]!.includes("since this morning"));
  await Bun.sleep(4000);
  check("nothing of the AI is left", !processes().some((p) => p.Name === "claude.exe"));

  // The receiver dies while a draft is written: it comes back, takes the draft over and sends it once.
  ask("And the long version? take your time");
  await until("a slow draft", () => read(join(state, "drafts")).includes("slow"), 60_000);
  const old = local<number>("pid")!;
  process.kill(old, "SIGKILL");
  await until("another receiver", () => { const pid = local<number>("pid"); return !!pid && pid !== old && serving().some((p) => p.ProcessId === pid); }, 60_000);
  await until("the slow reply", () => sent().length === 2, 120_000);
  check("written once", read(join(state, "drafts")).split("slow").length === 2);

  // The service itself starts the update, which replaces the program that runs and then the receiver.
  const before = local<number>("pid")!, plan = local<{ epoch: string }>("plan")!.epoch, service = processes().find((p) => p.Name === "shikigami-service.exe")!.ProcessId;
  release("new.zip", next);
  copyFileSync(join(built, slop + ".sha256"), join(releases, slop + ".sha256"));
  const found = join(homedir(), ".cache", "shikigami", "update-check.json");
  writeFileSync(found, JSON.stringify({ ...JSON.parse(read(found)), next_at: 0, behind_at: 1 })); // behind for long: it does not wait for its turn
  await until("the new version", () => run("--version").stdout.trim() === "shikigami " + next, 180_000);
  await until("the receiver of the new version", () => { const pid = local<number>("pid"); return !!pid && pid !== before && serving().some((p) => p.ProcessId === pid); }, 60_000);
  await until("the end of the update", () => !processes().some((p) => /_update-check|_refresh/.test(p.CommandLine)), 150_000);
  console.log(read(join(homedir(), ".cache", "shikigami", "update.log")));
  check("the update says it is done", (JSON.parse(read(found)).fails ?? 0) === 0 && read(join(homedir(), ".cache", "shikigami", "update.log")).includes("upgraded to " + next));
  check("the same service and coverage", processes().some((p) => p.ProcessId === service) && local<{ epoch: string }>("plan")!.epoch === plan);
  check("one receiver after the update", serving().length === 1);
  ask("A second question: the new build too?");
  await until("a reply by the new version", () => sent().length === 3, 120_000);

  // The update brought stop-slop along, so an answer in Chinese goes out too.
  check("stop-slop came with the update", existsSync(join(bin, "stop-slop.exe")));
  ask("新版上测试服了吗");
  await until("a reply in Chinese", () => sent().length === 4, 120_000);
  check("the reply is the Chinese draft", sent()[3]!.includes("今天上午发的"));

  // The look every five minutes may come at that very moment.
  const looks = Bun.spawn(["powershell", "-NoProfile", "-Command", "while ($true) { schtasks /Run /TN '" + taskName() + "' *> $null; Start-Sleep -Milliseconds 200 }"], { stdout: "ignore", stderr: "ignore" });
  await Bun.sleep(3_000);
  const gone = run("lark", "oncall", "uninstall").status === 0;
  looks.kill();
  check("uninstall", gone);
  await until("nothing runs any more", () => processes().length === 0, 20_000);
  check("the task is gone", spawnSync("schtasks", ["/Query", "/TN", taskName()]).status !== 0);
  console.log("old programs left:", readdirSync(bin).filter((f) => f.includes(".old-")).length);
  console.log("On-call works on Windows");
} catch (error) {
  console.log("FAILED", error);
  for (const f of [join(home, "oncall", "error.log"), join(homedir(), ".cache", "shikigami", "update.log"), join(state, "chat.jsonl"), join(state, "self.jsonl"), join(state, "drafts")]) console.log("--- " + f + "\n" + read(f).slice(-3000));
  try { console.log(processes()); const db = new Database(join(home, "oncall", "desk.sqlite"), { readonly: true }); console.log(db.query("select k, substr(v,1,300) v from local").all(), db.query("select * from events").all()); } catch (e) { console.log(e); }
  console.log(spawnSync("schtasks", ["/Query", "/TN", taskName(), "/V", "/FO", "LIST"], { encoding: "utf8" }).stdout);
  process.exitCode = 1;
} finally {
  for (const k of Object.keys(shared)) setUser(k, null);
  spawnSync("schtasks", ["/End", "/TN", taskName()]); spawnSync("schtasks", ["/Delete", "/TN", taskName(), "/F"]);
  for (const p of processes()) try { process.kill(p.ProcessId, "SIGKILL"); } catch { /* gone */ }
  server.stop(true);
}
process.exit();
