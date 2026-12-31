// Starting the notes of memory-use and syncing them, with a made-up memory-use and gh. Nothing is installed or fetched.
import { beforeEach, expect, test } from "bun:test";
import { codeIn, Notes, repoIn, type NotesDeps } from "../src/notes.ts";
import { remindNotes } from "../src/platforms/oncall-notes.ts";
import { RELEASES } from "../src/recommended.ts";
import type { Asks } from "../src/tools.ts";

let mode: "gone" | "old" | "none" | "local" | "synced", apple: number, ran: string[], hub: "gone" | "out" | "in", repos: { nameWithOwner: string; isEmpty: boolean }[], bind: string, problem: string | null, now: number, onWait: () => void, count: number, deps: NotesDeps, n: Notes;
const ok = (out = "", code = 0, err = "") => ({ code, out, err });
beforeEach(() => {
  mode = "gone"; apple = 0; ran = []; hub = "in"; repos = []; bind = ""; problem = null; now = 1e12; onWait = () => {}; count = 3;
  deps = {
    fits: true,
    run: async (args) => {
      if (mode === "gone") return null;
      if (args[0] === "notes") return ok("[]");
      if (args[0] !== "status") ran.push(args.join(" "));
      if (args[0] === "status") return mode === "old" ? ok("", 2, "invalid choice: 'status'") : ok(JSON.stringify({ dir: "/tmp/notes", mode, repo: mode === "synced" ? "kim/my-notes" : null, notes: count, last_sync: null, waiting: 0, problem }));
      if (args[1] === "--local") mode = "local";
      if (args[1] === "--repo") { if (bind) return ok("", 1, bind); mode = "synced"; }
      if (args[0] === "autosync") problem = null;
      return ok();
    },
    lacks: async () => apple > 0,
    askApple: async () => { ran.push("apple"); },
    put: async (upgrade) => { ran.push(upgrade ? "upgrade" : "install"); mode = mode === "old" ? "synced" : "none"; return undefined; },
    gh: async (args) => {
      if (hub === "gone") return null;
      if (args[0] === "repo") return ok(JSON.stringify(repos));
      return args[0] === "--version" || hub === "in" ? ok("kim") : ok("", 4, "HTTP 401");
    },
    getGh: async () => { ran.push("gh"); hub = "out"; return undefined; },
    login: async (code) => { ran.push("login"); code("AB12-CD34"); expect(view().code).toBe("AB12-CD34"); hub = "in"; return true; },
    open: async (what) => { ran.push("open " + what); },
    moved: () => { ran.push("moved"); },
    now: () => now, wait: async (ms) => { now += ms; if (apple > 0) apple--; onWait(); },
  };
  n = new Notes(deps, {}, "/nowhere");
});
const view = () => n.view() as any;
const settled = async () => { for (let i = 0; i < 400; i++) await Promise.resolve(); await Bun.sleep(1); };
const act = async (verb: string, words = "") => { const got = await n.act(verb, words, "en"); await settled(); return got; };
const yes = async (verb: string, words = "") => { const q = (await act(verb, words)) as Asks; expect(typeof q).toBe("object"); await q.do(); await settled(); return q; };

test("one press and a yes: installed, started, and found at once", async () => {
  expect(view().state).toBe("looking");
  await act("me-look");
  expect(view()).toEqual({ state: "none" });
  const q = await act("me-start") as Asks;
  expect(q.detail).toContain("Installs memory-use");
  expect(q.detail).not.toContain("Apple");
  expect(ran).toEqual([]);
  await q.do(); await settled();
  expect(ran).toEqual(["install", "init --local --yes", "moved"]);
  expect(view()).toMatchObject({ state: "local", dir: "/tmp/notes", count: 3 });
  expect(view().doing).toBeUndefined();
});

test("a memory-use that fails is not one that has to be set up", async () => {
  const run = deps.run, broken = { code: 1 as number | null, out: "", err: "Traceback\nPermissionError: [Errno 13] Permission denied: 'state.json'" };
  deps.run = async () => broken;
  await act("me-look");
  expect(view()).toEqual({ state: "failed", said: "PermissionError: [Errno 13] Permission denied: 'state.json'" });
  broken.code = 2; // its own fault, not a command that it does not know
  await act("me-look");
  expect(view().state).toBe("failed");
  mode = "local"; deps.run = run;
  await act("me-look");
  expect(view()).toMatchObject({ state: "local", count: 3 });
  expect(view().said).toBeUndefined();
});

test("without git and python3 it says that Apple's window comes, waits for it and goes on", async () => {
  apple = 3;
  const q = await yes("me-start");
  expect(q.detail).toContain("Apple");
  expect(ran.slice(0, 3)).toEqual(["apple", "install", "init --local --yes"]);
  expect(view().state).toBe("local");
});

test("the window of Apple was closed: it stops waiting and says so", async () => {
  apple = 1e9;
  await yes("me-start");
  await Bun.sleep(5);
  expect(view()).toMatchObject({ state: "none", trouble: { what: "apple" } });
  expect(ran).not.toContain("install");
});

test("who has notes already keeps them, and nothing is asked", async () => {
  mode = "synced";
  expect(await act("me-start")).toBeUndefined();
  expect(view()).toMatchObject({ state: "synced", repo: "kim/my-notes" });
  expect(ran).toEqual([]);
});

test("an older memory-use is no fault: it says that there is a newer one", async () => {
  mode = "old";
  await act("me-look");
  expect(view()).toEqual({ state: "old" });
  await act("me-update");
  expect(ran).toEqual(["upgrade", "moved"]);
  expect(view().state).toBe("synced");
});

test("an update that fails is said, and the offer stays", async () => {
  mode = "old"; deps.put = async () => "download";
  await act("me-look");
  await act("me-update");
  expect(view()).toEqual({ state: "old", trouble: { what: "update", why: "download" } });
  // To start with an old one updates it first, instead of failing on a command that it does not know.
  await yes("me-start");
  expect(view()).toEqual({ state: "old", trouble: { what: "install", why: "download" } });
});

test("a repository is chosen: gh comes first, then the sign-in with its code, then the list", async () => {
  mode = "local"; hub = "gone";
  repos = [{ nameWithOwner: "kim/shop", isEmpty: false }, { nameWithOwner: "kim/my-notes", isEmpty: true }];
  await act("me-look");
  const q = await yes("me-hub");
  expect(q.detail).toContain("cli/cli");
  expect(ran).toEqual(["gh", "login", "open https://github.com/login/device", "moved"]);
  expect(view().repos).toEqual([{ name: "kim/my-notes", empty: true }, { name: "kim/shop", empty: false }]);
  expect(view().code).toBeUndefined();
  const c = await yes("me-connect", "kim/my-notes");
  expect(c.detail).toContain("(3) go to kim/my-notes");
  expect(ran).toContain("init --repo kim/my-notes --yes");
  expect(view().state).toBe("synced");
  expect(view().repos).toBeUndefined();
});

test("the user makes the repository on the web, and only a new empty one is taken", async () => {
  mode = "local"; repos = [{ nameWithOwner: "kim/my-notes", isEmpty: false }];
  await act("me-look");
  let waits = 0;
  onWait = () => { waits++; if (waits === 2) repos.push({ nameWithOwner: "kim/full", isEmpty: false }); if (waits === 4) repos.push({ nameWithOwner: "kim/my-notes-2", isEmpty: true }); };
  await yes("me-new");
  expect(ran[0]).toBe("open https://github.com/new?visibility=private&name=my-notes-2");
  expect(ran).toContain("init --repo kim/my-notes-2 --yes");
  expect(view().state).toBe("synced");
});

test("what went wrong with the repository is named, and the notes stay here", async () => {
  mode = "local";
  await act("me-look");
  for (const [said, why] of [["github.com/kim/x is public; notes only go to a private repo", "public"], ["possible secrets, nothing was synced:", "secret"], ["could not look at github.com/kim/x: gh is missing or logged out", "login"], ["fatal: Could not resolve host: github.com", "offline"]]) {
    bind = said!;
    await yes("me-connect", "kim/x");
    expect(view()).toMatchObject({ state: "local", trouble: { what: "connect", why } });
  }
  await act("me-calm");
  expect(view().trouble).toBeUndefined();
});

test("an expired sign-in is renewed before the next sync; a sync that is off is turned on", async () => {
  mode = "synced"; problem = "login"; hub = "out";
  await act("me-look");
  await act("me-sync");
  expect(ran).toEqual(["login", "open https://github.com/login/device", "autosync run", "moved"]);
  ran = []; problem = "off"; await n.look();
  await act("me-sync");
  expect(ran).toEqual(["autosync on", "moved"]);
});

test("where memory-use does not run there is nothing to show", async () => {
  deps.fits = false;
  await act("me-look");
  expect(n.view()).toBeUndefined();
});

test("a repository is read from its name, its page or its address, and never an option or a password", () => {
  for (const [t, r] of [["kim/notes", "kim/notes"], [" https://github.com/kim/notes ", "kim/notes"], ["github.com/kim/notes.git", "kim/notes"], ["https://github.com/kim/notes/tree/main", "kim/notes"], ["git@gitlab.com:kim/notes.git", "git@gitlab.com:kim/notes.git"], ["https://gitea.example.com/kim/notes", "https://gitea.example.com/kim/notes"],
    ["--evil/x", undefined], ["notes", undefined], ["https://kim:word@example.com/notes", undefined], ["ext::sh -c x", undefined], ["", undefined]] as const) expect(repoIn(t)).toBe(r as string);
  expect(codeIn("! One-time code (AB12-CD34) copied to clipboard")).toBe("AB12-CD34");
  expect(codeIn("Open this URL: https://github.com/login/device")).toBeUndefined();
});

test("gh comes from GitHub's own releases", () => {
  const f = RELEASES.gh.file("2.108.0", "darwin", "arm64");
  expect(f).toBe("gh_2.108.0_macOS_arm64.zip");
  expect(RELEASES.gh.sums(f)).toBe("gh_2.108.0_checksums.txt");
  expect(RELEASES.gh.inside!(f)).toBe("gh_2.108.0_macOS_arm64/bin");
  expect(RELEASES.gh.file("2.108.0", "linux", "x64")).toBe("gh_2.108.0_linux_amd64.tar.gz");
});

test("that they are only here is said once, after some days", async () => {
  const kept = new Map<string, unknown>(), said: string[] = [], DAY = 86_400_000;
  const desk = { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: unknown) => { kept.set(k, v); if (k.startsWith("notice:") && v) said.push(k); }, plan: () => null, db: { run() {}, query: () => ({ all: () => [] }) } } as any;
  let alone = 0;
  const at = (days: number) => remindNotes(desk, { alone: async () => alone }, 1e12 + days * DAY);
  await at(0); alone = 2;
  await at(1); await at(4);
  expect(said).toEqual([]);
  await at(6.5);
  expect(said).toEqual(["notice:notes-alone"]);
  await at(7); await at(30);
  expect(said).toHaveLength(1);
});
