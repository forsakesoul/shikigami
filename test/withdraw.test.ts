// Taking a release back. GitHub is made up: a folder with a file for each release, and a gh that reads and changes it.
import { beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

let dir = "";
const program = (name: string, text: string) => { writeFileSync(join(dir, name), "#!/bin/sh\n" + text + "\n"); chmodSync(join(dir, name), 0o755); };
beforeEach(() => {
  dir = tempDir("withdraw-");
  mkdirSync(join(dir, "out")); mkdirSync(join(dir, "draft"));
  for (const t of ["app-v0.25.0", "app-v0.24.0", "v0.8.0", "v0.9.0", "v0.10.0"]) writeFileSync(join(dir, "out", t), "");
  writeFileSync(join(dir, "latest"), "v0.10.0\n");
  program("gh", `cd "${dir}"
case "$1 $2" in
"release list") case "$*" in *"isDraft == true"*) ls draft ;; *) ls out ;; esac ;;
"release edit") tag=$3; shift 5; for a in "$@"; do case "$a" in
  --draft) mv "out/$tag" draft/ ;; --draft=false) mv "draft/$tag" out/ ;; --latest) [ -e "out/$tag" ] && echo "$tag" > latest ;; esac; done ;;
"api -H") echo 'const Wants = "0.10.0"' ;;
"workflow run") echo "$*" >> tap ;;
*) exit 9 ;; esac`);
});
const run = (script: string, args: string[] = [], env: Record<string, string> = {}) => {
  const p = Bun.spawnSync(["sh", join(import.meta.dir, "..", script), ...args], { env: { PATH: dir + ":/usr/bin:/bin", HOME: dir, SHIKIGAMI_LANG: "en", ...env }, stdout: "pipe", stderr: "pipe" });
  return { code: p.exitCode, out: p.stdout.toString() + p.stderr.toString() };
};
const withdraw = (...args: string[]) => run("scripts/withdraw.sh", args);
const state = () => ({ out: readdirSync(join(dir, "out")).sort(), draft: readdirSync(join(dir, "draft")), latest: readFileSync(join(dir, "latest"), "utf8").trim() });
const posix = test.skipIf(process.platform === "win32");

posix("it says what would change, does it after a yes, and one command undoes it", () => {
  const before = state(), asked = withdraw("v0.10.0");
  expect([asked.code, state(), existsSync(join(dir, "tap"))]).toEqual([0, before, false]);
  expect(asked.out).toContain("the newest is then: v0.9.0");
  expect(asked.out).toContain("app-v0.25.0 was made for 0.10.0"); // the two are taken back separately
  expect(withdraw("v0.10.0", "--yes").code).toBe(0);
  expect(state()).toEqual({ out: ["app-v0.24.0", "app-v0.25.0", "v0.8.0", "v0.9.0"], draft: ["v0.10.0"], latest: "v0.9.0" });
  expect(readFileSync(join(dir, "tap"), "utf8")).toContain("homebrew-tap");
  expect(withdraw("v0.10.0", "--back").out).toContain("nothing was changed");
  expect(state().draft).toEqual(["v0.10.0"]);
  expect(withdraw("v0.10.0", "--back", "--yes").code).toBe(0);
  expect(state()).toEqual(before);
});

posix("the app is taken back alone and never becomes the latest release; an older one leaves the newest as it is", () => {
  expect(withdraw("app-v0.25.0", "--yes").code).toBe(0);
  expect(state()).toMatchObject({ draft: ["app-v0.25.0"], latest: "v0.10.0" });
  expect(withdraw("app-v0.25.0", "--back", "--yes").code).toBe(0);
  expect(state()).toMatchObject({ draft: [], latest: "v0.10.0" });
  expect(withdraw("v0.9.0", "--yes").code).toBe(0);
  expect(state()).toMatchObject({ draft: ["v0.9.0"], latest: "v0.10.0" });
});

posix("what is not there, or not understood, changes nothing", () => {
  const before = state();
  for (const wrong of [["v0.11.0", "--yes"], ["v0.10.0", "--back", "--yes"], ["main", "--yes"], ["v0.10.0", "--now"], ["v0.10", "--yes"], []]) expect([wrong, withdraw(...wrong).code === 0]).toEqual([wrong, false]);
  expect(state()).toEqual(before);
});

posix("the installer, asked for a version that was taken back, says so and leaves the program alone", () => {
  const bin = join(dir, "bin"), program_ = join(bin, "shikigami");
  mkdirSync(bin); writeFileSync(program_, "the one there is");
  program("gh", "exit 1");
  // Nothing is there, or it goes away between the program and its checksum.
  for (const there of ["never", "*.tar.gz"]) {
    program("curl", 'while [ "$1" != -o ]; do shift; done; case "$2" in ' + there + ") echo x > \"$2\" ;; *) exit 22 ;; esac");
    const r = run("install.sh", [], { SHIKIGAMI_INSTALL_DIR: bin, SHIKIGAMI_VERSION: "v0.10.0" });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("v0.10.0 could not be downloaded. It may have been taken back");
    expect([readFileSync(program_, "utf8"), readdirSync(bin)]).toEqual(["the one there is", ["shikigami"]]);
  }
});
