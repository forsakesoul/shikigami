// The signed command line: app/sign-cli.sh adds it to a release, install.sh prefers it and never fails because of it.
// GitHub is a folder and codesign a stand-in: no key is touched and nothing is loaded from the network.
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const root = join(import.meta.dir, ".."), unix = test.skipIf(process.platform === "win32");
const sh = (cwd: string, script: string, env: Record<string, string> = {}) => spawnSync("/bin/sh", ["-c", script], { cwd, encoding: "utf8", env: { ...process.env, ...env } });
function setup() {
  const dir = tempDir("signed-cli-"), bin = join(dir, "bin"), hub = join(dir, "hub"), home = join(dir, "home");
  for (const d of [bin, hub, home]) mkdirSync(d);
  const stub = (name: string, text: string) => writeFileSync(join(bin, name), "#!/bin/sh\n" + text, { mode: 0o755 });
  stub("uname", 'case "$1" in -s) echo Darwin ;; *) echo arm64 ;; esac\n');
  stub("lipo", 'case "$2" in */x64/*) echo x86_64 ;; *) echo arm64 ;; esac\n');
  stub("curl", "exit 22\n");
  stub("gh", `echo "$*" >>"$HUB/../calls"
verb=$2; shift 2
case "$verb" in
view) cd "$HUB"; for f in *; do echo "$f sha256:$(shasum -a 256 "$f" | awk '{print $1}')"; done ;;
upload) cp "$2" "$HUB/" ;;
download) to=.; got=1
  while [ $# -gt 0 ]; do case "$1" in -D) to=$2; shift ;; -p) if [ -f "$HUB/$2" ]; then cp "$HUB/$2" "$to/"; got=0; fi; shift ;; esac; shift; done
  exit $got ;;
esac
`);
  // Signing leaves a line in the program; only a program with it, and with the right name, passes the check for our certificate.
  stub("codesign", `echo "$*" >>"$HUB/../signing"
for f; do :; done
case "$*" in
*"--force"*) while [ "$1" != -i ]; do shift; done; echo "# signed as $2" >>"$f" ;;
*"-R="*) for a; do case "$a" in -R=*) if [ -x /usr/bin/csreq ]; then /usr/bin/csreq -r="\${a#-R=}" -t >/dev/null || exit 1; fi ;; esac; done # as macOS reads it
  grep -q "# signed as shikigami-" "$f" && case "$*" in *"\\"$(sed -n 's/^# signed as //p' "$f")\\""*) ;; *) exit 1 ;; esac ;;
*--entitlements*) echo allow-jit ;;
esac
`);
  /** A program that says its version and answers like the service. */
  const put = (name: string, more = "", version = "1.2.3") => {
    const from = join(dir, "pack"); rmSync(from, { recursive: true, force: true }); mkdirSync(from);
    writeFileSync(join(from, "shikigami"), '#!/bin/sh\ncase "$1" in --version) echo "shikigami ' + version + '" ;; lark) read x; echo \'{"id":1,"ok":true}\' ;; esac\n' + more, { mode: 0o755 });
    expect(sh(hub, 'tar czf "$1" -C "$2" shikigami && shasum -a 256 "$1" >"$1.sha256"'.replaceAll("$1", name).replaceAll("$2", from)).status).toBe(0);
  };
  const env = { PATH: bin + ":" + process.env.PATH, HUB: hub, HOME: home, PAUSE: "0", SHIKIGAMI_HOME: join(home, ".shikigami"), SHIKIGAMI_INSTALL_DIR: join(home, "bin"), SHIKIGAMI_VERSION: "v1.2.3", SHIKIGAMI_INSTALL_APP: "0", SHIKIGAMI_INSTALL_SKILL: "0", SHIKIGAMI_LANG: "en", CI: "1" };
  const install = (more = {}) => { rmSync(env.SHIKIGAMI_INSTALL_DIR, { recursive: true, force: true }); const r = sh(dir, 'sh "' + root + '/install.sh"', { ...env, ...more }); return { status: r.status, program: r.status === 0 ? readFileSync(join(env.SHIKIGAMI_INSTALL_DIR, "shikigami"), "utf8") : r.stderr }; };
  const sign = (args: string) => sh(dir, 'sh "' + root + '/app/sign-cli.sh" ' + args, env);
  return { dir, hub, put, install, sign, uploads: () => (existsSync(join(dir, "calls")) ? readFileSync(join(dir, "calls"), "utf8") : "").split("\n").filter((l) => l.startsWith("release upload")).length };
}
const ARM = "shikigami-darwin-arm64", SIGNED = ARM + "-signed.tar.gz", MARK = "# signed as shikigami-arm64\n";

unix("a release gets its signed command line once, and it is what is installed", () => {
  const s = setup();
  s.put(ARM + ".tar.gz"); s.put("shikigami-darwin-x64.tar.gz");
  expect(s.sign("v1.2.3")).toMatchObject({ status: 0 });
  expect([s.uploads(), readdirSync(s.hub).length]).toEqual([0, 4]); // without --publish it only tries
  const r = s.sign("--publish v1.2.3");
  expect([r.status, r.stderr]).toEqual([0, ""]);
  expect(readdirSync(s.hub).filter((f) => f.includes("signed"))).toHaveLength(4);
  expect(readFileSync(join(s.dir, "signing"), "utf8")).toContain("--options runtime");
  expect(s.install().program).toContain(MARK);
  expect(s.install({ SHIKIGAMI_VERSION: "latest" }).program).toContain(MARK);
  expect(s.sign("--publish v1.2.3")).toMatchObject({ status: 0 });
  expect(s.uploads()).toBe(4);
  // One that got only half way is finished.
  rmSync(join(s.hub, SIGNED + ".sha256"));
  expect(s.sign("--publish v1.2.3")).toMatchObject({ status: 0 });
  expect(s.uploads()).toBe(6);
}, 60_000);

unix("a download that is not what was released is not signed", () => {
  const s = setup();
  s.put(ARM + ".tar.gz"); s.put("shikigami-darwin-x64.tar.gz", "", "1.2.2");
  expect(s.sign("--publish v1.2.3").stderr).toContain("is not v1.2.3");
  writeFileSync(join(s.hub, ARM + ".tar.gz.sha256"), "00  x\n");
  expect(s.sign("--publish v1.2.3").stderr).toContain("checksum");
  expect(s.sign("--publish 1.2.3").status).toBe(2);
  expect(s.uploads()).toBe(0);
}, 60_000);

unix("whatever is wrong with the signed one, the usual one is installed", () => {
  const s = setup();
  s.put(ARM + ".tar.gz", "# usual\n");
  const usual = () => { const r = s.install(); expect(r.program).toContain("# usual\n"); expect(r.status).toBe(0); };
  usual(); // none
  s.put(SIGNED, MARK);
  expect(s.install().program).toContain(MARK);
  writeFileSync(join(s.hub, SIGNED + ".sha256"), "00  x\n"); usual();
  writeFileSync(join(s.hub, SIGNED + ".sha256"), ""); usual();
  rmSync(join(s.hub, SIGNED + ".sha256")); usual();
  s.put(SIGNED, "# signed as somebody\n"); usual();
  s.put(SIGNED, MARK, "1.2.2"); usual(); // another version
  s.put(SIGNED, "exit 1\n" + MARK); usual(); // it does not run
  // The check of the usual one is as strict as before.
  writeFileSync(join(s.hub, ARM + ".tar.gz.sha256"), "00  x\n");
  expect(s.install()).toMatchObject({ status: 1, program: expect.stringContaining("Checksum mismatch") });
}, 60_000);
