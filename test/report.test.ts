import { expect, test } from "bun:test";
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { withoutNames } from "../src/report-names.ts";
import { cmdReport, commandOf, prefillUrl, redact, relatedIssues, reportNotice, wantsReportHint } from "../src/report.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp.ts";
autoCleanupTempDirs();

/** A stand-in gh: lists issues.json, records what it was asked to post, answers with a URL unless "broken". */
function setup(issues: unknown[] = []) {
  const dir = tempDir("shikigami-report-");
  writeFileSync(join(dir, "issues.json"), JSON.stringify(issues));
  writeFileSync(join(dir, "gh"), [
    "#!/bin/sh", "d='" + dir + "'",
    'if [ -f "$d/offline" ]; then echo offline >&2; exit 1; fi',
    'if [ "$2" = list ]; then cat "$d/issues.json"; exit 0; fi',
    'if [ "$2" = view ]; then if [ -f "$d/comments.json" ]; then cat "$d/comments.json"; else echo "{\\"comments\\":[]}"; fi; exit 0; fi',
    'echo "$@" >> "$d/calls"; cat > "$d/body"',
    'if [ -f "$d/broken" ]; then echo "HTTP 502" >&2; exit 1; fi',
    'if [ "$2" = comment ]; then echo "https://github.com/a/b/issues/$3#issuecomment-1"; else echo https://github.com/a/b/issues/7; fi',
  ].join("\n") + "\n");
  chmodSync(join(dir, "gh"), 0o755);
  const env = { SHIKIGAMI_HOME: join(dir, "home"), SHIKIGAMI_REPORT_GH: join(dir, "gh"), SHIKIGAMI_REPORT_REPO: "a/b", PATH: process.env.PATH };
  let later = 0;
  const run = (args: string[], confirm: (q: string) => string | null = () => null, stdin = "") => {
    const out: string[] = [];
    const push = (s: string) => { out.push(s); };
    const code = cmdReport(args, { env, version: "9.9.9", lang: "en", log: push, err: push, confirm, stdin: () => stdin, names: () => ["Mira Sandoval", "Tealbrook Ops", "shikigami", "王小明"], later: () => { later++; } });
    return { code, out: out.join("\n") };
  };
  const draft = (title = "party read has no --since", note = "Had to page through the whole group.") =>
    /(?:Draft|noted as) ([0-9a-f]{8})/.exec(run(["--title", title, "--note", note]).out)![1]!;
  return { dir, env, run, draft, later: () => later, posted: () => existsSync(join(dir, "calls")) };
}

test("a draft is only saved, and filing needs the user's OK", () => {
  const s = setup();
  const id = s.draft();
  expect(s.run(["submit", id]).code).toBe(4);
  expect(s.posted()).toBe(false);
  expect(s.run(["list"]).out).toContain("party read has no --since");
  const filed = s.run(["submit", id, "--yes"]);
  expect(filed).toEqual({ code: 0, out: "Filed: https://github.com/a/b/issues/7" });
  expect(readFileSync(join(s.dir, "body"), "utf8")).toContain("shikigami 9.9.9");
  expect(s.run(["submit", id, "--yes"]).out).toContain("Already filed");
  expect(readFileSync(join(s.dir, "calls"), "utf8").trim().split("\n")).toHaveLength(1);
});

test("only the user lets reports go out by themselves, and a session's submit still needs their OK", () => {
  const s = setup(), id = s.draft();
  expect(s.run(["mode", "auto"]).code).toBe(4);
  expect(s.run(["mode", "auto"], () => "no").code).toBe(4);
  expect(s.run(["mode", "auto"], () => "yes").code).toBe(0);
  expect(s.run(["submit", id]).code).toBe(4);
  expect(s.posted()).toBe(false);
  expect(s.run(["mode", "local"]).code).toBe(0);
  expect(s.run(["submit", id, "--yes"]).code).toBe(4);
  expect(s.run(["mode", "ask"]).code).toBe(4);
  expect(s.posted()).toBe(false);
});

test("one text is enough; it is saved at once, without names, and the same again is only counted", () => {
  const s = setup();
  const first = s.run(["Reading Tealbrook Ops stops at 50. Mira Sandoval and 王小明 wrote more, so I read it twice.", "--command", "shikigami lark party read 'Tealbrook Ops' --since 2026-01-01", "--code", "E_PAGE", "--in", "lark"]);
  expect(first.code).toBe(0);
  for (const n of ["Tealbrook", "Mira", "Sandoval", "王小明", "2026-01-01"]) expect(first.out).not.toContain(n);
  for (const n of ["Command: `shikigami lark party read --since`", "Error: `E_PAGE`", "Chat app: lark"]) expect(first.out).toContain(n);
  expect(s.later()).toBe(1);
  expect(s.run(["Reading Tealbrook Ops stops at 50. Again."]).out).toContain("2 times now");
  expect(s.later()).toBe(1);
  expect(s.posted()).toBe(false);
});

test("what of a command line may be public", () => {
  expect(commandOf("/opt/bin/shikigami lark send Mira 'hello there' --need=x --file /a/b")).toBe("shikigami lark send --need --file");
  expect(commandOf("shikigami lark send -- --secret")).toBe("shikigami lark send");
  expect(commandOf("TOKEN=abc shikigami x")).toBe("");
});

test("the app: a click sends, a session cannot click", () => {
  const s = setup(), id = s.draft();
  Object.assign(s.env, { CLAUDECODE: "1" });
  expect(s.run(["send", "all", "--json"]).code).toBe(4);
  expect(s.run(["mode", "auto", "--json"]).code).toBe(4);
  delete (s.env as Record<string, string | undefined>).CLAUDECODE;
  const seen = JSON.parse(s.run(["--json"]).out);
  expect(seen).toMatchObject({ mode: "ask", drafts: [{ id, times: 1 }] });
  expect(JSON.parse(s.run(["send", "all", "--json"]).out).drafts[0].url).toContain("issues/7");
  const doubtful = s.draft("send fails", "with token=abcdef123456");
  expect(JSON.parse(s.run(["send", "all", "--json"]).out).drafts[0].url).toBeUndefined(); // not with the others
  s.run(["drop", doubtful]);
  const next = s.draft("watch is silent");
  writeFileSync(join(s.dir, "offline"), "");
  expect(JSON.parse(s.run(["send", next, "--json"]).out).open[0]).toContain("issues/new?title=watch");
  expect(JSON.parse(s.run(["drop", next, "--json"]).out).drafts).toHaveLength(1);
});

test("names", () => {
  expect(withoutNames("Ask mira sandoval in Tealbrook Ops about shikigami lark", ["Mira Sandoval", "Tealbrook Ops", "lark", "shikigami"])).toEqual({ text: "Ask [name] in [name] about shikigami lark", count: 2 });
  expect(withoutNames("the annual plan", ["Ann"]).text).toBe("the annual plan");
});

test("an open issue on the same subject has to be answered first", () => {
  const s = setup([{ number: 5, title: "party read: add a --since option", url: "https://github.com/a/b/issues/5", body: "" }]);
  const id = s.draft();
  const refused = s.run(["submit", id, "--yes"]);
  expect(refused.code).toBe(4);
  expect(refused.out).toContain("#5");
  expect(s.posted()).toBe(false);
  expect(s.run(["submit", id, "--yes", "--issue", "5"]).out).toContain("issues/5#issuecomment-1");
  expect(s.run(["submit", s.draft("party read: --since is missing"), "--yes", "--new"]).out).toContain("issues/7");
});

test("no gh: a page to open; a lost answer is found in the tracker, not posted twice", () => {
  const s = setup();
  const id = s.draft();
  writeFileSync(join(s.dir, "offline"), "");
  const offline = s.run(["submit", id, "--yes"]);
  expect(offline.code).toBe(2);
  expect(offline.out).toContain("https://github.com/a/b/issues/new?title=party%20read");
  rmSync(join(s.dir, "offline"));
  writeFileSync(join(s.dir, "broken"), "");
  expect(s.run(["submit", id, "--yes"]).code).toBe(3);
  const body = readFileSync(join(s.dir, "body"), "utf8");
  writeFileSync(join(s.dir, "issues.json"), JSON.stringify([{ number: 8, title: "x", url: "https://github.com/a/b/issues/8", body }]));
  expect(s.run(["submit", id, "--yes"])).toEqual({ code: 0, out: "Already filed: https://github.com/a/b/issues/8" });
  expect(readFileSync(join(s.dir, "calls"), "utf8").trim().split("\n")).toHaveLength(1);
});

test("a comment whose answer was lost is not posted twice", () => {
  const s = setup();
  const id = s.draft();
  writeFileSync(join(s.dir, "broken"), "");
  expect(s.run(["submit", id, "--yes", "--issue", "5"]).code).toBe(3);
  const body = readFileSync(join(s.dir, "body"), "utf8");
  writeFileSync(join(s.dir, "comments.json"), JSON.stringify({ comments: [{ body, url: "https://github.com/a/b/issues/5#issuecomment-2" }] }));
  expect(s.run(["submit", id, "--yes", "--issue", "5"]).out).toBe("Already filed: https://github.com/a/b/issues/5#issuecomment-2");
  expect(readFileSync(join(s.dir, "calls"), "utf8").trim().split("\n")).toHaveLength(1);
});

test("a note may be a list, or come from stdin", () => {
  const s = setup();
  expect(s.run(["--title", "t", "--note", "- step one\n- step two"]).out).toContain("- step one\n- step two");
  expect(s.run(["--title", "u", "--note", "-"], undefined, "from stdin\n").out).toContain("from stdin");
});

test("redaction", () => {
  const gone = ["om_abc123def456", "oc_0123456789abcdef", "wxid_abcdef123456", "12345678@chatroom", "C0ABCDEF123", "me@example.com",
    "https://corp.example.com/wiki/abc", "192.168.1.20", "13800138000", "-1001234567890", "xoxp-1234567890-abc", "ghp_abcdefghijklmnopqrst"];
  for (const secret of gone) {
    const r = redact("see " + secret + " here");
    expect(r.text).not.toContain(secret);
    expect(r.count).toBeGreaterThan(0);
  }
  expect(redact("token=abc123 next").text).toBe("token=[redacted] next");
  const kept = "on_message cli_version cli_runner, shikigami lark party join <oc_chat> --to claude-0a1b2c3d, 95000 tokens, https://github.com/leeguooooo/shikigami/issues/5";
  expect(redact(kept)).toEqual({ text: kept, count: 0 });
  expect(redact("/Users/someone/x", "/Users/me").text).toBe("~/x");
  // No GitHub notification for a stranger, commands stay copyable.
  expect(redact("ask @someone, run `npx @larksuite/cli`").text).toBe("ask @\u200bsomeone, run `npx @larksuite/cli`");
});

test("related issues and the prefilled page", () => {
  const issues = [{ number: 1, title: "机器人发的消息无法叫醒会话", url: "" }, { number: 2, title: "Slack threads", url: "" }];
  expect(relatedIssues("群里机器人消息叫醒不了会话", issues).map((i) => i.number)).toEqual([1]);
  expect(relatedIssues("telegram login loops", issues)).toEqual([]);
  expect(prefillUrl("a/b", "t", "反馈😀".repeat(2000)).length).toBeLessThanOrEqual(7500);
});

test("failures in an agent's shell bring the hint, once an hour; a person hears about waiting drafts", () => {
  const s = setup();
  const send = ["lark", "party", "send"];
  const notice = (args: string[], code: number, terminal: boolean, now = 1e12) => reportNotice(args, code, terminal, "en", s.env, now);
  expect(notice(send, 4, false)).toBeNull();
  expect(notice(send, 1, false)).toContain("shikigami report '");
  expect(notice(send, 1, false, 1e12 + 60_000)).toBeNull();
  expect(notice(send, 1, false, 1e12 + 3_600_000)).toContain("shikigami report '");
  expect(notice(send, 0, true)).toBeNull();
  const id = s.draft();
  expect(notice(send, 0, true)).toContain("1 report draft(s)");
  s.run(["submit", id, "--yes"]);
  expect(notice(send, 0, true)).toBeNull();
  for (const args of [["lark", "serve"], ["lark", "hook"], ["serve"], ["doctor"], ["report"], ["_update-check"]]) expect(wantsReportHint(args, 1)).toBe(false);
});
