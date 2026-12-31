// The compiled CLI starts its own background readers. No browser, mailbox or agent is needed.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { changeX } from "../../src/platforms/x/settings.ts";

const built = resolve(process.argv[2]!), root = realpathSync.native(mkdtempSync(join(tmpdir(), "式神 replies ")));
const win = process.platform === "win32", ext = win ? ".exe" : "";
mkdirSync(join(root, "state"));
for (const name of ["shikigami", "ocs", "mail-use", "chrome-use"]) {
  copyFileSync(join(built, (name.endsWith("-use") ? "fake-replies" : name) + ext), join(root, name + ext));
}
// Give the reader a daytime zone even on a runner where it is night.
const hour = new Date().getUTCHours();
const env: NodeJS.ProcessEnv = { ...process.env, HOME: root, USERPROFILE: root, OCS_HOME: join(root, "ocs-home"),
  SHIKIGAMI_HOME: join(root, "home"), SHIKIGAMI_LANG: "en", SHIKIGAMI_NO_UPDATE_CHECK: "1", SHIKIGAMI_NO_STATS: "1",
  TZ: hour >= 8 && hour < 21 ? "UTC" : "Etc/GMT-12" };
for (const k of Object.keys(env)) if (/^(path|OCS_(X|MAIL)_CLI)$/i.test(k)) delete env[k];
env[win ? "Path" : "PATH"] = root + delimiter + (win ? process.env.SystemRoot + "\\System32" : "/usr/bin:/bin");
function run(...args: string[]) {
  const r = spawnSync(join(root, "shikigami" + ext), args, { cwd: root, env, encoding: "utf8", timeout: 30_000 });
  if (r.status !== 0) throw Error(args.join(" ") + ": " + (r.error ?? r.stderr));
}
const read = (file: string) => { try { return readFileSync(file, "utf8"); } catch { return ""; } };
try {
  run("x", "on", "--browser", "trial");
  changeX(env, (s) => { s.next = 0; });
  run("x", "watch", "123", "--once");
  run("mail", "watch", "box:Sent:1", "--once");
  for (let i = 0; i < 100; i++) {
    const all = read(join(root, "state", "woken.jsonl")).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
    if (all.length >= 2) {
      if (all.length !== 2 || !all.every((w) => !w.window && w.to === "claude-abcdef12") ||
          !["mail answer", "post answer"].every((t) => all.some((w) => w.text.includes(t)))) throw Error(JSON.stringify(all));
      console.log("Mail and X woke the right session without a window");
      break;
    }
    if (i === 99) throw Error(["x", "mail"].map((p) => read(join(env.OCS_HOME!, p, "poller.log"))).join("\n") + JSON.stringify(all));
    await Bun.sleep(500);
  }
} finally {
  try { run("x", "stop"); } finally { run("mail", "stop"); }
}
