import { expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Runs .github/take.sh with a gh that only writes down what it was asked, and answers with the claims given. */
function run(env: Record<string, string>, answers: { claim?: string; listed?: string; pulls?: string } = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "take-")), log = join(dir, "log");
  writeFileSync(log, "");
  writeFileSync(join(dir, "gh"), `#!/bin/sh
case "$*" in
  *"/comments?"*) echo "$CLAIM" ;;
  *"/timeline?"*) echo "$PULLS" ;;
  "issue list"*) echo "$LISTED" ;;
  *) echo "$*" >> "$LOG" ;;
esac
`);
  chmodSync(join(dir, "gh"), 0o755);
  const done = Bun.spawnSync(["sh", join(import.meta.dir, "../.github/take.sh")], { env: { PATH: dir + ":" + process.env.PATH, LOG: log, REPO: "o/r", NUMBER: "7", WHO: "ada", TEXT: "", LABELS: "",
    CLAIM: answers.claim ?? "", LISTED: answers.listed ?? "", PULLS: answers.pulls ?? "", ...env } });
  expect(done.stderr.toString()).toBe("");
  expect(done.exitCode).toBe(0);
  return readFileSync(log, "utf8");
}
const old = String(Math.floor(Date.now() / 1000) - 8 * 86400), fresh = String(Math.floor(Date.now() / 1000) - 86400);

test("a ticked box or /take keeps the issue for that person, once", () => {
  for (const env of [{ EVENT: "issues", TEXT: "It fails.\n- [x] I want to fix this myself" }, { EVENT: "issue_comment", TEXT: "/take\r\nI know where it is" }]) {
    const did = run(env);
    expect(did).toContain("--add-label taken");
    expect(did).toContain("<!-- taken:ada -->");
    expect(run({ ...env, LABELS: "bug taken" }, { claim: "ada " + fresh })).toBe("");
  }
  expect(run({ EVENT: "issue_comment", TEXT: "/take", LABELS: "taken" }, { claim: "bob " + fresh })).toContain("already");
});

test("nothing happens for other text, also when it holds shell code", () => {
  for (const TEXT of ["- [ ] I want to fix this myself", "no box", "$(gh hacked) `gh hacked`"]) expect(run({ EVENT: "issues", TEXT })).toBe("");
  expect(run({ EVENT: "issue_comment", TEXT: "/takeover" })).toBe("");
});

test("only who took it gives it back", () => {
  const drop = { EVENT: "issue_comment", TEXT: "/drop", LABELS: "taken" };
  expect(run(drop, { claim: "ada " + fresh })).toContain("--remove-label taken");
  expect(run(drop, { claim: "bob " + fresh })).toBe("");
});

test("after a week without a pull request it is open again", () => {
  const daily = (claim: string, pulls = "") => run({ EVENT: "schedule" }, { listed: "7", claim, pulls });
  expect(daily("ada " + old)).toContain("--remove-label taken");
  expect(daily("ada " + old, "9")).toBe("");
  expect(daily("ada " + fresh)).toBe("");
  expect(daily("")).toBe("");
});
