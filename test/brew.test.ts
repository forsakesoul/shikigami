// Shikigami from Homebrew. Homebrew, its folders, git and the programs are made up; no real one is asked or changed.
import { Database } from "bun:sqlite";
import { afterAll, beforeEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { receiverRunning } from "../src/platforms/lark/oncall.ts";
import { updateCheck } from "../src/auto-update.ts";
import { brewed, findBrew, program, sameProgram } from "../src/brew.ts";
import { watchProgram } from "../src/brew-watch.ts";
import { packUp } from "../src/platforms/lark/pack-up.ts";
import { servicePlist } from "../src/platforms/lark/oncall-bar.ts";
import { matchesService } from "../src/platforms/lark/refresh.ts";
import { cmdToBrew, cmdUpgrade, tellTwo } from "../src/upgrade.ts";
import type { Env } from "../src/update-state.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";

autoCleanupTempDirs();
void receiverRunning;
const server = Bun.serve({ port: 0, fetch: () => Response.json({ tag_name: "v0.4.0" }) });
afterAll(() => server.stop(true));

let home = "", prefix = "", env: Env = {}, said: string[] = [];
const put = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, "#!/bin/sh\n" + text + "\n"); chmodSync(path, 0o755); };
/** A program that says its version and notes who had it take over. */
const shiki = (v: string) => 'case "$1" in --version) echo shikigami ' + v + ' ;; lark) echo "' + v + ' $*" >> "' + home + '/calls"; if [ -e "' + home + '/fail-refresh" ]; then [ "' + v + '" = 0.3.0 ]; fi ;; esac';
const keg = (v: string) => join(prefix, "Cellar", "shikigami", v, "bin", "shikigami");
const pour = (v: string) => { put(keg(v), shiki(v)); const link = join(prefix, "bin", "shikigami"); rmSync(link, { force: true }); mkdirSync(dirname(link), { recursive: true }); symlinkSync("../Cellar/shikigami/" + v + "/bin/shikigami", link); };
const calls = () => (existsSync(join(home, "calls")) ? readFileSync(join(home, "calls"), "utf8").trim().split("\n") : []);
const old = () => join(home, ".local", "bin", "shikigami");
const version = (bin: string) => String(spawnSync(bin, ["--version"], { encoding: "utf8" }).stdout).trim();
/** What the tap has, and what goes wrong. */
const tap = (v: string, fails = "", pinned = false) => {
  put(join(prefix, "pour"), 'v="$1"; d="' + prefix + '/Cellar/shikigami/$v/bin"; mkdir -p "$d"; sed "s/@V@/$v/g" "' + prefix + '/program" > "$d/shikigami"; chmod 755 "$d/shikigami"; ln -sf "../Cellar/shikigami/$v/bin/shikigami" "' + prefix + '/bin/shikigami"');
  writeFileSync(join(prefix, "program"), "#!/bin/sh\n" + (fails === "broken" ? "exit 1" : shiki("@V@")) + "\n");
  put(join(prefix, "bin", "git"), 'echo "git $*" >> "' + home + '/brews"; ' + (fails === "git" ? "exit 1" : "exit 0"));
  put(join(prefix, "bin", "brew"), 'echo "$*" >> "' + home + '/brews"\ncase "$1" in --repository) echo "' + prefix + '" ;; info) l=$(basename "$(readlink "' + prefix + '/var/homebrew/linked/shikigami")" 2>/dev/null); [ -e "' + home + '/unknown" ] && l=; [ "$l" = ' + v + ' ] && o=false || o=true; printf \'{"formulae":[{"versions":{"stable":"' + v + '"},"pinned":' + pinned + ',"linked_keg":"%s","outdated":%s,"installed":[{"version":"%s"}]}]}\' "$l" "$o" "$l" ;;\n install|upgrade) [ "$2" = --cask ] && exit ' + (fails === "cask" ? 1 : 0) + "; " + (fails === "brew" ? "exit 1" : '/bin/sh "' + prefix + '/pour" ' + v) + " ;; esac");
};
const brews = () => readFileSync(join(home, "brews"), "utf8").trim().split("\n");
beforeEach(() => {
  home = tempDir("brew-home-"); prefix = join(tempDir("brew-prefix-"), "homebrew"); said = [];
  // macOS leads /var elsewhere, and a program sees where it really is.
  mkdirSync(prefix, { recursive: true }); prefix = realpathSync(prefix);
  env = { HOME: home, PATH: join(prefix, "bin") + ":/usr/bin:/bin", SHIKIGAMI_NO_USUAL_PLACES: "1", SHIKIGAMI_UPGRADE_LATEST_URL: server.url.href, SHIKIGAMI_UPGRADE_INSTALLER: "/nowhere" };
});
const how = () => ({ env, log: (s: string) => { said.push(s); }, err: (s: string) => { said.push(s); }, lang: "en" as const, wait: 0 });

test("what outlives a version names the link that stays, also after that version was removed", () => {
  pour("0.3.0");
  const link = join(prefix, "bin", "shikigami");
  expect(program(keg("0.3.0"), home)).toBe(link);
  expect(program(link, home)).toBe(link);
  rmSync(join(prefix, "Cellar"), { recursive: true });
  expect(program(keg("0.3.0"), home)).toBe(link);
  // Not from Homebrew: as before.
  for (const p of ["/usr/local/bin/shikigami", old(), "/opt/homebrew/bin/bun"]) { expect(program(p, home)).toBe(p); expect(brewed(p)).toBeNull(); }
  // Who moved keeps the old place, and what names it is still right.
  mkdirSync(dirname(old()), { recursive: true }); symlinkSync(link, old());
  expect(program(keg("0.3.0"), home)).toBe(old());
  pour("0.4.0");
  expect(sameProgram(old(), link)).toBeTrue();
  expect(matchesService("501 " + old() + " lark serve --interval 30", 501, link, "poller")).toBeTrue();
  expect(matchesService("501 /other/shikigami lark serve", 501, link, "poller")).toBeFalse();
});

test("an update goes through Homebrew, for this package alone, and the services follow", async () => {
  pour("0.3.0"); tap("0.4.0");
  expect(await cmdUpgrade("0.3.0", { check: false, json: false }, { ...how(), execPath: keg("0.3.0") })).toBe(0);
  expect(version(join(prefix, "bin", "shikigami"))).toBe("shikigami 0.4.0");
  expect(calls()).toEqual(["0.4.0 lark _refresh"]);
  expect(brews().filter((l) => /^(fetch|upgrade|install|cleanup|update)/.test(l))).toEqual(["fetch --formula leeguooooo/tap/shikigami", "upgrade --formula leeguooooo/tap/shikigami", "cleanup leeguooooo/tap/shikigami"]);
});

/** Homebrew that takes the link away and then does not get on. */
const cut = (then: string, link = "exit 1") => {
  pour("0.3.0"); tap("0.4.0");
  const brew = join(prefix, "bin", "brew");
  writeFileSync(brew, readFileSync(brew, "utf8").replace('case "$1" in', 'case "$1" in upgrade) rm -f "' + prefix + '/bin/shikigami"; mkdir -p "' + prefix + '/Cellar/shikigami/0.4.0"; ' + then + " ;; link) " + link + " ;;"));
};
const gone = (pid: string) => { try { process.kill(Number(pid), 0); return false; } catch { return true; } };
const link = () => join(prefix, "bin", "shikigami");
test("an upgrade that breaks off leaves the command: Homebrew links it again, or it is put back as Homebrew does", async () => {
  const go = () => cmdUpgrade("0.3.0", { check: false, json: false }, { ...how(), execPath: keg("0.3.0") });
  cut("exit 1", 'ln -s ../Cellar/shikigami/0.3.0/bin/shikigami "' + prefix + '/bin/shikigami"');
  expect(await go()).toBe(2);
  expect([version(link()), said.at(-1)]).toEqual(["shikigami 0.3.0", "shikigami: Homebrew could not install 0.4.0; the installed version still works"]);
  expect(existsSync(join(prefix, "var"))).toBeFalse();
  cut("exit 1");
  expect(await go()).toBe(2);
  expect(version(link())).toBe("shikigami 0.3.0");
  expect([readlinkSync(link()), readlinkSync(join(prefix, "var", "homebrew", "linked", "shikigami"))]).toEqual(["../Cellar/shikigami/0.3.0/bin/shikigami", "../../../Cellar/shikigami/0.3.0"]);
  // Broken off before, and nobody put it back.
  rmSync(link()); cut("exit 1"); rmSync(link());
  expect(await go()).toBe(2);
  expect(version(link())).toBe("shikigami 0.3.0");
  expect(calls()).toEqual([]);
});
for (const how_ of ["takes too long", "is told to stop"]) test("an upgrade that " + how_ + " is ended with all it started, and the command is there", async () => {
  // One child that does not listen, with a child of its own.
  cut('/bin/sh -c \'trap "" TERM; echo $$ > "' + home + '/child"; sleep 300 & echo $! > "' + home + '/grandchild"; while :; do sleep 1; done\' & echo $! > /dev/null; wait');
  const listen = process.listenerCount("SIGTERM"), run = cmdUpgrade("0.3.0", { check: false, json: false }, { ...how(), execPath: keg("0.3.0"), patience: how_ === "takes too long" ? 1500 : 60_000 });
  if (how_ === "is told to stop") { while (!existsSync(join(home, "grandchild"))) await Bun.sleep(50); process.emit("SIGTERM"); }
  expect(await run).toBe(2);
  expect(version(link())).toBe("shikigami 0.3.0");
  for (const f of ["child", "grandchild"]) expect(gone(readFileSync(join(home, f), "utf8").trim())).toBeTrue();
  expect(brews().filter((l) => l.startsWith("upgrade"))).toHaveLength(1);
  expect(process.listenerCount("SIGTERM")).toBe(listen);
}, 60_000);
/** What Homebrew has fetched, with the receipt of the version in use. */
const cache = (v: string, more = "") => {
  const dir = join(home, "cache"); put(join(dir, "shikigami"), shiki(v));
  spawnSync("tar", ["-czf", join(dir, "got.tar.gz"), "-C", dir, "shikigami"]);
  mkdirSync(join(prefix, "Formula"), { recursive: true }); writeFileSync(join(prefix, "Formula", "shikigami.rb"), 'class Shikigami\n  def install\n    bin.install "shikigami"\n    bin.install_symlink "shikigami" => "shiki"\n' + more + "  end\nend\n");
  writeFileSync(join(prefix, "Cellar", "shikigami", "0.3.0", "INSTALL_RECEIPT.json"), JSON.stringify({ installed_on_request: true, later: { a: [1] }, time: 1, source: { tap: "leeguooooo/tap", also: "kept", versions: { stable: "0.3.0", version_scheme: 0 } } }));
  symlinkSync("shikigami", join(prefix, "Cellar", "shikigami", "0.3.0", "bin", "shiki")); symlinkSync("../Cellar/shikigami/0.3.0/bin/shiki", join(prefix, "bin", "shiki"));
  const brew = join(prefix, "bin", "brew"); writeFileSync(brew, readFileSync(brew, "utf8").replace('case "$1" in', 'case "$1" in --cache) echo "' + dir + '/got.tar.gz" ;;'));
};
const placed = () => {
  const at = join(prefix, "Cellar", "shikigami", "0.4.0"), receipt = JSON.parse(readFileSync(join(at, "INSTALL_RECEIPT.json"), "utf8"));
  expect(version(link())).toBe("shikigami 0.4.0");
  expect([link(), join(prefix, "bin", "shiki"), join(prefix, "opt", "shikigami"), join(prefix, "var", "homebrew", "linked", "shikigami")].map((l) => readlinkSync(l))).toEqual(["../Cellar/shikigami/0.4.0/bin/shikigami", "../Cellar/shikigami/0.4.0/bin/shiki", "../Cellar/shikigami/0.4.0", "../../../Cellar/shikigami/0.4.0"]);
  expect(receipt).toMatchObject({ installed_on_request: true, later: { a: [1] }, source: { tap: "leeguooooo/tap", also: "kept", versions: { stable: "0.4.0", version_scheme: 0 } } });
  expect(receipt.time).toBeGreaterThan(1);
  expect(existsSync(join(at, ".brew", "shikigami.rb"))).toBeTrue();
  expect(readdirSync(join(prefix, "var", "homebrew", "tmp"))).toEqual([]);
};
test("the new version is put in place without the sandbox of Homebrew, which can stand still, and Homebrew goes on with it", async () => {
  cut("exit 1"); cache("0.4.0");
  expect(await cmdUpgrade("0.3.0", { check: false, json: false }, { ...how(), execPath: keg("0.3.0") })).toBe(0);
  placed();
  expect(brews().filter((l) => /^(fetch|upgrade|cleanup)/.test(l)).map((l) => l.split(" ")[0])).toEqual(["fetch", "cleanup"]);
  expect(calls()).toEqual(["0.4.0 lark _refresh"]);
});
test("a version that Homebrew does not know afterwards is taken away again, and Homebrew does the upgrade itself", async () => {
  pour("0.3.0"); tap("0.4.0"); cache("0.4.0"); writeFileSync(join(home, "unknown"), "");
  const brew = join(prefix, "bin", "brew");
  writeFileSync(brew, readFileSync(brew, "utf8").replace("install|upgrade)", 'install|upgrade) { ls "' + prefix + '/Cellar/shikigami"; "' + link() + '" --version; readlink "' + prefix + '/opt/shikigami" "' + prefix + '/bin/shiki"; } >> "' + home + '/seen";'));
  expect(await cmdUpgrade("0.3.0", { check: false, json: false }, { ...how(), execPath: keg("0.3.0") })).toBe(0);
  expect(readFileSync(join(home, "seen"), "utf8").trim().split("\n")).toEqual(["0.3.0", "shikigami 0.3.0", "../Cellar/shikigami/0.3.0", "../Cellar/shikigami/0.3.0/bin/shiki"]);
  expect(brews().filter((l) => l.startsWith("upgrade"))).toHaveLength(1);
  expect(version(link())).toBe("shikigami 0.4.0");
});
test("a formula that does more is left to Homebrew, and somebody else's shiki stays", async () => {
  pour("0.3.0"); tap("0.4.0"); cache("0.4.0", '    man1.install "shikigami.1"\n');
  const go = () => cmdUpgrade("0.3.0", { check: false, json: false }, { ...how(), execPath: keg("0.3.0") });
  expect(await go()).toBe(0);
  expect(brews().some((l) => l.startsWith("upgrade"))).toBeTrue();
  rmSync(join(prefix, "Cellar"), { recursive: true }); rmSync(join(prefix, "bin", "shiki")); rmSync(join(home, "brews")); rmSync(join(home, "cache"), { recursive: true });
  pour("0.3.0"); tap("0.4.0"); cache("0.4.0");
  put(join(prefix, "theirs"), "echo theirs"); rmSync(join(prefix, "bin", "shiki")); symlinkSync("../theirs", join(prefix, "bin", "shiki"));
  expect(await go()).toBe(0);
  expect([brews().some((l) => l.startsWith("upgrade")), readlinkSync(join(prefix, "bin", "shiki")), version(link())]).toEqual([false, "../theirs", "shikigami 0.4.0"]);
});
test("a download with another version in it, or a Homebrew that is busy with this package, leaves all as it was", async () => {
  const go = () => cmdUpgrade("0.3.0", { check: false, json: false }, { ...how(), execPath: keg("0.3.0"), patience: 1500 });
  cut("sleep 300"); cache("0.3.9");
  expect(await go()).toBe(2);
  expect([version(link()), existsSync(join(prefix, "Cellar", "shikigami", "0.4.0"))]).toEqual(["shikigami 0.3.0", false]);
  if (process.platform !== "darwin") return;
  const lock = join(prefix, "var", "homebrew", "locks", "shikigami.formula.lock");
  mkdirSync(dirname(lock), { recursive: true });
  rmSync(join(home, "cache"), { recursive: true }); rmSync(join(prefix, "bin", "shiki")); rmSync(join(prefix, "Cellar"), { recursive: true });
  cut("sleep 300"); cache("0.4.0");
  const holds = Bun.spawn(["/usr/bin/lockf", "-k", lock, "/bin/sleep", "60"]);
  try { await Bun.sleep(300); expect(await go()).toBe(2); expect(version(link())).toBe("shikigami 0.3.0"); } finally { holds.kill(); }
}, 60_000);
test("without the download nothing is taken apart", async () => {
  pour("0.3.0"); tap("0.4.0");
  const brew = join(prefix, "bin", "brew");
  writeFileSync(brew, readFileSync(brew, "utf8").replace('case "$1" in', 'case "$1" in fetch) exit 1 ;;'));
  expect(await cmdUpgrade("0.3.0", { check: false, json: false }, { ...how(), execPath: keg("0.3.0") })).toBe(2);
  expect(brews().some((l) => l.startsWith("upgrade"))).toBeFalse();
  rmSync(link()); // lost before: comes back without a download too
  expect(await cmdUpgrade("0.3.0", { check: false, json: false }, { ...how(), execPath: keg("0.3.0") })).toBe(2);
  expect(version(link())).toBe("shikigami 0.3.0");
});
test("upgraded with Homebrew by hand: asked to upgrade, on-call that runs since before moves on, and only then", async () => {
  pour("0.4.0"); tap("0.4.0");
  const go = () => cmdUpgrade("0.4.0", { check: false, json: false }, { ...how(), execPath: keg("0.4.0") });
  expect(await go()).toBe(0);
  expect(calls()).toEqual([]); // no on-call
  mkdirSync(join(home, ".shikigami", "oncall"), { recursive: true });
  const db = new Database(join(home, ".shikigami", "oncall", "desk.sqlite"));
  db.exec("create table local(k text primary key, v text)");
  const began = (at: number) => db.query("insert or replace into local values('started',?)").run(JSON.stringify(at));
  began(Date.now() + 60_000);
  expect(await go()).toBe(0);
  expect(calls()).toEqual([]);
  began(Date.now() - 3_600_000);
  expect(await cmdUpgrade("0.4.0", { check: true, json: false }, { ...how(), execPath: keg("0.4.0") })).toBe(0);
  expect(calls()).toEqual([]);
  expect(await go()).toBe(0);
  expect(calls()).toEqual(["0.4.0 lark _refresh"]);
  db.close();
});

test("a tap that is behind is no failure; a pinned one is left alone; what fails keeps the version there is", async () => {
  pour("0.3.0"); tap("0.3.0");
  const look = () => updateCheck("0.3.0", { ...how(), execPath: keg("0.3.0"), working: () => false, place: 0 });
  expect(await look()).toBe("waits");
  tap("0.4.0", "", true);
  expect(await look()).toBe("done");
  expect(version(join(prefix, "bin", "shikigami"))).toBe("shikigami 0.3.0");
  for (const what of ["git", "brew"]) { tap("0.4.0", what); expect(await look()).toBe("failed"); expect(version(join(prefix, "bin", "shikigami"))).toBe("shikigami 0.3.0"); }
  expect(calls()).toEqual([]);
});

test("a version that was taken back: not fetched while the tap still names it, and no trouble for whoever has it", async () => {
  pour("0.3.0"); tap("0.5.0"); // the newest release is 0.4.0
  const look = (v: string) => updateCheck(v, { ...how(), execPath: keg(v), working: () => false, place: 0 });
  expect(await look("0.3.0")).toBe("waits");
  expect(said.at(-1)).toContain("0.5.0 was taken back");
  expect(brews().some((l) => l.startsWith("upgrade"))).toBeFalse();
  pour("0.5.0"); tap("0.4.0");
  expect(await look("0.5.0")).toBe("current");
  expect(version(join(prefix, "bin", "shikigami"))).toBe("shikigami 0.5.0");
});

const move = () => cmdToBrew("0.3.0", { ...how(), execPath: old(), app: () => true });
test("from the installer to Homebrew: the old place becomes a link, and the app is taken over", async () => {
  put(old(), shiki("0.3.0")); tap("0.4.0");
  expect(await move()).toBe(0);
  expect(readlinkSync(old())).toBe(join(prefix, "bin", "shikigami"));
  expect(version(old())).toBe("shikigami 0.4.0");
  expect(calls()).toEqual(["0.4.0 lark _refresh"]);
  expect(existsSync(old() + ".before-brew")).toBeFalse();
  expect(brews().at(-1)).toBe("install --cask --adopt leeguooooo/tap/shikigami-app");
  expect(await cmdToBrew("0.4.0", { ...how(), execPath: old() })).toBe(0);
  expect(said.at(-1)).toContain("already");
});
test("a tap from before Shikigami was in it is brought up to date first", async () => {
  put(old(), shiki("0.3.0")); tap("0.4.0");
  const brew = join(prefix, "bin", "brew"), git = join(prefix, "bin", "git");
  // Until git has pulled, Homebrew knows no such formula.
  put(git, 'case "$*" in *pull*) : > "' + home + '/pulled" ;; esac');
  writeFileSync(brew, readFileSync(brew, "utf8").replace("#!/bin/sh\n", '#!/bin/sh\n[ "$1" = install ] && [ ! -e "' + home + '/pulled" ] && exit 1\n'));
  expect(await move()).toBe(0);
  expect(version(old())).toBe("shikigami 0.4.0");
});
test("the app that cannot be taken over does not undo it", async () => {
  put(old(), shiki("0.3.0")); tap("0.4.0", "cask");
  expect(await move()).toBe(0);
  expect(version(old())).toBe("shikigami 0.4.0");
});

for (const [step, set] of Object.entries({
  "no Homebrew": () => { env.PATH = "/usr/bin:/bin"; },
  "the installation fails": () => tap("0.4.0", "brew"),
  "the new program does not run": () => tap("0.4.0", "broken"),
  "the tap is older": () => tap("0.2.0"),
  "the tap cannot be fetched": () => { pour("0.3.0"); tap("0.4.0", "git"); },
  "the link cannot be made": () => { tap("0.4.0"); mkdirSync(join(old() + ".to-brew", "x"), { recursive: true }); },
  "the services do not move": () => { tap("0.4.0"); writeFileSync(join(home, "fail-refresh"), ""); },
})) test("moving to Homebrew, " + step + ": the old program is there and in charge", async () => {
  put(old(), shiki("0.3.0"));
  const was = readFileSync(old(), "utf8"), file = lstatSync(old()).ino;
  set();
  expect(await move()).toBe(2);
  expect(lstatSync(old()).isSymbolicLink()).toBeFalse();
  expect([readFileSync(old(), "utf8"), lstatSync(old()).ino]).toEqual([was, file]);
  expect(version(old())).toBe("shikigami 0.3.0");
  expect(existsSync(old() + ".before-brew")).toBeFalse();
  // Whatever moved is called back by the old program.
  expect(calls()).toEqual(step === "the services do not move" ? ["0.4.0 lark _refresh", "0.3.0 lark _refresh"] : []);
});

test("removed is only what has neither link nor versions for ten minutes; an upgrade cut short is waited for", () => {
  pour("0.3.0");
  let at = 1_000_000, busy = false;
  const here = brewed(keg("0.3.0"))!, look = watchProgram({ here, now: () => at, busy: () => busy });
  const during = (minutes: number) => { let r = look(); for (let i = 0; i < minutes * 2; i++) { at += 30_000; r = look(); } return r; };
  expect(during(30)).toBe("same");
  rmSync(here.bin);
  expect(during(60)).toBe("same"); // the versions are there
  pour("0.3.0"); rmSync(here.keg, { recursive: true });
  expect(during(60)).toBe("same"); // the link is there
  rmSync(here.bin);
  expect(during(9)).toBe("same");
  at += 60 * 60_000; // it slept
  expect(during(9)).toBe("same");
  expect(during(2)).toBe("gone");
  // Upgraded by hand.
  pour("0.4.0"); busy = true;
  expect(during(5)).toBe("same");
  busy = false;
  expect(during(2)).toBe("replaced");
  expect(watchProgram({ here: null })()).toBe("same");
});

test("after it was removed on-call tells the user, then takes its login item away; what is covered stays", async () => {
  const plist = servicePlist(home), done: string[] = [], bin = join(prefix, "bin", "shikigami");
  mkdirSync(dirname(plist), { recursive: true });
  const kept: Record<string, unknown> = { plan: { owner: "ou_1" }, generation: "g" }, desk = { get: (k: string) => kept[k], set: (k: string, v: unknown) => { kept[k] = v; }, plan: () => kept.plan } as never;
  const given = { home, program: bin, notify: async (a: string, b: string) => { done.push("mac " + (existsSync(plist) ? "before" : "after") + " " + /brew install [\w/-]+/.exec(b)?.[0]); void a; }, lark: async () => { done.push("lark"); throw Error("offline"); }, unhook: () => { done.push("hooks"); throw Error("no file"); }, unlink: () => { done.push("links"); }, bootout: () => { done.push("bootout " + existsSync(plist)); } };
  writeFileSync(plist, "<string>/somewhere/else</string>");
  expect(await packUp(desk, given)).toBeFalse();
  writeFileSync(plist, "<string>" + bin + "</string>");
  pour("0.3.0");
  expect(await packUp(desk, given)).toBeFalse(); // it is back
  rmSync(prefix, { recursive: true });
  expect(await packUp(desk, given)).toBeTrue();
  expect(done).toEqual(["mac before brew install leeguooooo/tap/shikigami", "lark", "hooks", "links", "bootout false"]);
  expect(kept.plan).toEqual({ owner: "ou_1" });
  expect(kept.generation).not.toBe("g");
});

test("two of them are mentioned once", () => {
  put(old(), shiki("0.3.0"));
  const say = () => { said = []; tellTwo("status", env, old(), (s) => { said.push(s); }); return said.length; };
  expect(say()).toBe(0);
  tap("0.4.0"); pour("0.4.0");
  tellTwo("status", env, keg("0.4.0"), () => { throw Error("not from Homebrew's own"); });
  tellTwo("serve", env, old(), () => { throw Error("not from a service"); });
  expect([say(), say()]).toEqual([1, 0]);
});

test("Homebrew is found where it usually is or on the PATH", () => {
  tap("0.4.0");
  expect(findBrew(env)?.prefix).toBe(prefix);
  expect(findBrew({ ...env, PATH: "/usr/bin" })).toBeNull();
});
