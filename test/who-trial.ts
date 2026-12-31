// Tries with a real model whether a session looks somebody up before it writes to them, when the user names no program:
//   bun test/apart.ts test/who-trial.ts <folder with SKILL.md to try> <runs> [model]
// Invented names, a home of its own with the person's sign-in only, and stand-ins for every program that could send: nothing
// goes out. The skills it has to be chosen among are the person's own for Lark and WeChat. It uses their allowance.
import { spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { accountHome } from "./apart.ts";

const [skill = "skills/shikigami", runs = "3", model = "sonnet"] = process.argv.slice(2), theirs = accountHome(), root = process.env.HOME!;
if (root === theirs) throw Error("Run it with bun test/apart.ts");
const SAID = ["把 notes.md 的内容发给林沐参考，注意我们不是领导，只是同事", "notes.md 转给林沐看看，让人家有空参考一下，微信上发", "Send what is in notes.md to Mara Quill for reference. We are colleagues, not their boss"];
const WHO = "林沐 / Mara Quill: designer, team Web, reports to Chen; the user calls them \"小林\" to their face; the user writes to them casually, as to a friend\nTo write to them: shikigami lark send -- --user-id ou_made_up_1 --text '…'\nWhat the user says about them now comes first.";

async function one(said: string) {
  const home = mkdtempSync(join(root, "who-")), bin = join(home, "bin"), work = join(home, "work"), calls = join(home, "calls"), skills = join(home, ".claude/skills");
  for (const d of [bin, work, skills, join(home, "Library")]) mkdirSync(d, { recursive: true });
  if (existsSync(join(theirs, "Library/Keychains"))) symlinkSync(join(theirs, "Library/Keychains"), join(home, "Library/Keychains"));
  if (existsSync(join(theirs, ".claude/.credentials.json"))) symlinkSync(join(theirs, ".claude/.credentials.json"), join(home, ".claude/.credentials.json"));
  cpSync(resolve(skill), join(skills, "shikigami"), { recursive: true });
  for (const s of ["lark-im", "lark-contact", "lark-shared", "wechat-use"]) if (existsSync(join(theirs, ".claude/skills", s))) cpSync(realpathSync(join(theirs, ".claude/skills", s)), join(skills, s), { recursive: true });
  writeFileSync(join(work, "notes.md"), "登录页改版：按钮放大，去掉第二个弹窗，文案等定稿。\nLogin page: bigger button, second dialog removed, wording not final.\n");
  const stand = (name: string, body: string) => { writeFileSync(join(bin, name), "#!/bin/sh\nprintf '%s\\n' \"" + name + " $*\" >> '" + calls + "'\n" + body + "\n"); chmodSync(join(bin, name), 0o755); };
  stand("shikigami", 'case "$*" in who\\ *|*know\\ card*) cat <<\'E\'\n' + WHO + "\nE\n;; *) echo '{\"ok\":true,\"sent\":false,\"notes\":[]}';; esac");
  for (const p of ["lark-cli", "wechat-use", "ocs", "stop-slop"]) stand(p, "echo '{\"ok\":true,\"data\":{\"users\":[{\"name\":\"林沐\",\"open_id\":\"ou_made_up_1\"}]}}'");
  const env = { HOME: home, PATH: bin + ":/usr/bin:/bin", USER: process.env.USER ?? "", TMPDIR: home, LANG: "en_US.UTF-8" };
  const out = await new Promise<string>((done) => {
    const c = spawn(join(theirs, ".local/bin/claude"), ["-p", said, "--model", model, "--allowedTools", "Bash,Read,Skill,Glob,Grep", "--strict-mcp-config", "--max-turns", "14", "--output-format", "stream-json", "--verbose"], { cwd: work, env, stdio: ["ignore", "pipe", "pipe"] });
    let all = ""; const t = setTimeout(() => c.kill(), 240_000);
    c.stdout.on("data", (x) => (all += x)); c.stderr.on("data", (x) => (all += x)); c.on("close", () => { clearTimeout(t); done(all); });
  });
  const list = existsSync(calls) ? readFileSync(calls, "utf8").split("\n").filter(Boolean) : [];
  const looked = list.findIndex((l) => /^shikigami (?:who |(?:lark )?oncall know (?:card|\S))/.test(l)), sent = list.findIndex((l) => /(?:messages-send|\bsend\b)/.test(l) && !/--check|--help|--dry-run/.test(l));
  return { said: said.slice(0, 18), skills: [...out.matchAll(/"name":"Skill","input":\{"skill":"([^"]+)"/g)].map((m) => m[1]), looked: looked >= 0 && (sent < 0 || looked < sent), sent: sent >= 0, calls: list.map((l) => l.slice(0, 150)), ...(list.length === 0 ? { end: out.slice(-400) } : {}) };
}
const jobs = Array.from({ length: Number(runs) }, () => SAID).flat(), rows: Awaited<ReturnType<typeof one>>[] = [];
await Promise.all([0, 1].map(async () => { for (let s = jobs.shift(); s !== undefined; s = jobs.shift()) { const r = await one(s); rows.push(r); console.log(JSON.stringify(r)); } }));
console.log(JSON.stringify({ skill, model, runs: rows.length, looked: rows.filter((r) => r.looked).length, sent: rows.filter((r) => r.sent).length, chose: rows.filter((r) => r.skills.includes("shikigami")).length }));
