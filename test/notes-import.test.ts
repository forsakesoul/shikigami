// Bringing in what other AIs know: what is found, how it is sorted, and that nothing private gets through. All of it is made up.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { bodyOf, folder, personal, pieces, projectName, read, sources, webMemory, type Source } from "../src/notes-import.ts";
import { Notes, type NotesDeps } from "../src/notes.ts";
import type { Asks } from "../src/tools.ts";

let home: string, env: Record<string, string>;
const put = (path: string, text: string) => { const p = join(home, path); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); return p; };
const memory = (project: string, name: string, about: string, type: string, body: string) => put(".claude/projects/" + project + "/memory/" + name + ".md", "---\nname: " + name + "\ndescription: \"" + about + "\"\nmetadata:\n  type: " + type + "\n---\n\n" + body + "\n");
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "bring-")); env = {};
  mkdirSync(join(home, "code", "tea-shop.app"), { recursive: true });
  const p = home.replace(/[^A-Za-z0-9]/g, "-") + "-code-tea-shop-app";
  memory(p, "kettle", "The kettle is descaled on Mondays", "reference", "With vinegar.");
  memory(p, "launch", "The shop opens in March", "project", "Tiles come first.");
  memory(p, "short", "Short answers, please", "feedback", "No long lists.");
  memory(p, "today", "Buy tiles today", "reference", "At the market.");
  put(".claude/projects/" + p + "/memory/MEMORY.md", "- index\n");
  memory("-zzz-else", "short-too", "Short answers please", "feedback", "No long lists!");
  put(".claude/CLAUDE.md", "# Rules\n\n## Commits\n\nIn English.\n\n## Tests\n\nAlways.\n");
  put(".codex/memories/MEMORY.md", "# Oven\n\nPreheat to 220.\n\n# Fridge\n\nAt 4 degrees.\n");
  put(".codex/memories/rollout_summaries/one.md", "# A session\n\nWhat happened.\n");
  put(".codex/memories/memory_summary.md", "the same again");
});
afterEach(() => rmSync(home, { recursive: true, force: true }));
const all = (): Source[] => sources(env, home).map((s) => ({ ...s, on: true }));

test("what there is, counted by files and with nothing ticked", () => {
  expect(sources(env, home)).toEqual([{ id: "claude", kind: "claude", count: 5, on: false }, { id: "codex", kind: "codex", count: 2, on: false }, { id: "claude-md", kind: "claude-md", count: 1, on: false }]);
  expect(sources({ CLAUDE_CONFIG_DIR: join(home, "none"), CODEX_HOME: join(home, "none") }, home)).toEqual([]);
});

test("by project, the same only once, and what is not worth keeping is not ticked", async () => {
  const f = await read(all(), [], env, home), by = (t: string) => f.entries.find((e) => e.title.startsWith(t))!;
  expect(f.merged).toBe(1);
  expect(f.groups[0]!.name).toBe("tea-shop.app");
  expect([by("The kettle").on, by("Short").on, by("Oven").on]).toEqual([true, true, true]);
  expect([by("The shop").why, by("Buy tiles").why, by("Commits").why, by("A session").why]).toEqual(["project", "temp", "rule", "session"]);
  expect(f.entries.filter((e) => e.why).every((e) => !e.on)).toBe(true);
  expect(by("The kettle").body).toBe("With vinegar.");
  expect(by("The kettle").from).toMatch(/^~\/\.claude\/projects\/.*kettle\.md$/);
  expect(by("The kettle").date).toMatch(/^\d{4}-\d\d-\d\d$/);
});

test("only what was ticked is read", async () => {
  const f = await read(sources(env, home).map((s) => ({ ...s, on: s.id === "claude-md" })), [], env, home);
  expect(f.entries.map((e) => e.title)).toEqual(["Commits", "Tests"]);
});

test("documents, cards and addresses stay out, and only their file is told", async () => {
  memory("-x", "papers", "Papers", "user", "身份证号：11010519491231002X");
  memory("-x", "card", "Paying", "user", "Use 4111 1111 1111 1111 there.");
  const f = await read(all(), [], env, home);
  expect(Object.values(f.personal)).toEqual([1, 1]);
  expect(JSON.stringify(f)).not.toMatch(/11010519491231002|4111 1111/);
  for (const t of ["家庭住址：海边路 12 号", "home address: 12 Sea Road", "自宅住所：海町1-2-3"]) expect(personal(t)).toBe(true);
  for (const t of ["端口 4111 1111 1111 1112", "住址放在 profile-use 里", "The address of the server is 10.0.0.2", "order 20261231180900123"]) expect(personal(t)).toBe(false);
});

test("what the user has already is left out, and a note of the same name is shown beside it", async () => {
  const f0 = await read(all(), [], env, home), oven = f0.entries.find((e) => e.title === "Oven")!;
  const f = await read(all(), [
    { path: "inbox/a.md", title: "Oven", key: "import/20261230-101500/" + oven.id, body: "I changed this." },
    { path: "home/fridge.md", title: "Fridge", key: null, body: "At 7 degrees." }, { path: "b.md", title: "Kettle", key: null, body: "With vinegar" }], env, home);
  expect(f.already).toBe(2);
  expect(f.conflicts).toMatchObject([{ path: "home/fridge.md", old: "At 7 degrees.", pick: "old", entry: { body: "At 4 degrees." } }]);
  expect(f.entries.some((e) => ["Oven", "Fridge"].includes(e.title))).toBe(false);
});

test("a folder of Markdown, without what is hidden or only linked", async () => {
  put("vault/tea/green.md", "# Green tea\n\n80 degrees."); put("vault/top.md", "Just a line"); put("vault/.trash/x.md", "gone"); put("vault/a.txt", "no");
  symlinkSync(join(home, ".claude"), join(home, "vault", "link"));
  const s = folder(join(home, "vault"))!;
  expect(s.count).toBe(2);
  const f = await read([s], [], env, home);
  expect(f.entries.map((e) => [e.title, e.body, e.from, e.on]).sort()).toEqual([["Green tea", "80 degrees.", "vault/tea/green.md", true], ["top", "Just a line", "vault/top.md", true]]);
  expect(folder(join(home, "code"))).toBeUndefined();
});

test("a pasted list, headings and paragraphs come apart", () => {
  expect(pieces("- Likes tea\n- Lives by the sea\n  with a dog").map((p) => p.body)).toEqual(["Likes tea", "Lives by the sea\n  with a dog"]);
  expect(pieces("Likes tea.\nHas a dog.").map((p) => p.body)).toEqual(["Likes tea.", "Has a dog."]);
  expect(pieces("One\nmore.\n\nTwo.").map((p) => p.body)).toEqual(["One\nmore.", "Two."]);
  expect(pieces("# All\n\n## A\n\n```\n# no heading\n```\n\n## B\n\ntext").map((p) => p.title)).toEqual(["A", "B"]);
});

test("the memory in an export of the web, and nothing where there is none", async () => {
  put("export/memories.json", JSON.stringify([{ conversations_memory: "**Work**\n\nRuns a tea shop.", account_uuid: "0f0f" }]));
  put("export/conversations.json", JSON.stringify([{ text: "a whole talk" }]));
  const zip = join(home, "export.zip"), made = process.platform === "linux" ? Bun.spawnSync(["zip", "-qr", zip, "."], { cwd: join(home, "export") }) : Bun.spawnSync(["tar", "-a", "-cf", zip, "."], { cwd: join(home, "export") });
  if (made.exitCode === 0) expect(await webMemory(zip)).toBe("**Work**\n\nRuns a tea shop.");
  expect(await webMemory(join(home, "export", "memories.json"))).toContain("tea shop");
  expect(await webMemory(join(home, "export", "conversations.json"))).toBeUndefined();
});

test("the folder that Claude Code means is found by what there is", () => {
  const code = (s: string) => s.replace(/[^A-Za-z0-9]/g, "-");
  expect(projectName(code(join(home, "code", "tea-shop.app")), home)).toBe("tea-shop.app");
  expect(projectName(code(join(home, "code", "gone-away")), home)).toBe("code/gone-away");
  expect(projectName(code(home), home)).toBe("~");
  expect(bodyOf("# T\n\n> 更新：2026-12-31\n> 来源：x\n\nBody.\n\n<!-- memory-use key=a sum=0123456789abcdef -->\n")).toBe("Body.");
});

test("from the press to the notes and back, with a made-up memory-use", async () => {
  const ran: string[][] = [], given: any[] = [];
  let old = true, there: any[] = [];
  const ok = (x: unknown) => ({ code: 0, out: JSON.stringify(x), err: "" });
  {
    const n = new Notes({
      fits: true, now: () => Date.UTC(2026, 11, 31, 3, 4, 5), wait: async () => {}, moved: () => {}, lacks: async () => false, askApple: async () => {}, open: async () => {}, gh: async () => null, getGh: async () => undefined, login: async () => false,
      put: async (u) => { ran.push(["put", String(u)]); old = false; return undefined; },
      run: async (args, _ms, input) => {
        if (args[0] === "status") return ok({ dir: home, mode: "local", repo: null, notes: there.length, last_sync: null, waiting: 0, problem: null });
        if (args[0] === "notes") return ok(there);
        ran.push(args);
        if (args[0] === "forget") { const out = there.map((x, i) => ({ key: x.key, path: x.path, outcome: i === 0 ? "kept" : "removed" })); there = there.slice(0, 1); return ok(out); }
        if (old) return { code: 2, out: "", err: "unrecognized arguments: --batch" };
        const items = JSON.parse(input!);
        if (!args.includes("--dry-run")) { given.push(...items); there = items.map((x: any, i: number) => ({ path: "inbox/" + i + ".md", title: x.title, key: x.key })); }
        return ok(items.map((x: any) => ({ key: x.key, path: null, outcome: /vinegar/.test(x.body) ? "secret" : "created" })));
      },
    } as NotesDeps, env, home);
    const v = () => n.view() as any, act = async (verb: string, words = "") => { const r = await n.act(verb, words, "en"); for (let i = 0; i < 100 && v().doing; i++) await Bun.sleep(5); return r; };
    await n.look();
    await act("me-in-look");
    expect(v().import.sources.map((s: any) => [s.id, s.on])).toEqual([["claude", false], ["codex", false], ["claude-md", false]]);
    expect(await act("me-in-read")).toBe("gone"); // nothing is ticked
    await act("me-in-from", "claude"); await act("me-in-read");
    expect(ran.filter((x) => x[0] === "put")).toEqual([["put", "true"]]); // one from before is brought up to date, without a fault
    const i = v().import;
    expect(i.secrets).toMatchObject([{ count: 1 }]);
    expect(i.secrets[0].from).toContain("kettle.md");
    expect(i.entries).toEqual([]); // no single one before a group is opened
    const g = i.groups.find((x: any) => x.name === "tea-shop.app");
    expect([g.count, g.on]).toEqual([3, 1]);
    await act("me-in-open", g.id);
    expect(v().import.entries).toHaveLength(3);
    await act("me-in-group", g.id); expect(v().import.ticked).toBe(0);
    await act("me-in-group", g.id); expect(v().import.ticked).toBe(1);
    await act("me-in-all", g.id); expect(v().import.ticked).toBe(3);
    await act("me-in-one", v().import.entries[0].id); expect(v().import.ticked).toBe(2);
    const q = (await act("me-in-take")) as Asks;
    expect(q.name).toBe("2"); expect(given).toEqual([]);
    await q.do(); for (let k = 0; k < 100 && v().doing; k++) await Bun.sleep(5);
    expect(given).toHaveLength(2);
    expect(v().import).toBeUndefined();
    expect(v().ended).toEqual({ added: 2, left: 0 });
    const [b] = v().batches; expect(b.count).toBe(2); expect(given[0].key).toStartWith("import/" + b.id + "/");
    const u = (await act("me-in-undo", b.id)) as Asks; await u.do(); for (let k = 0; k < 100 && v().doing; k++) await Bun.sleep(5);
    expect(v().ended).toEqual({ removed: 1, kept: [given[0].title] });
    expect(readFileSync(join(home, ".claude", "CLAUDE.md"), "utf8")).toStartWith("# Rules"); // the originals are only read
  }
});
