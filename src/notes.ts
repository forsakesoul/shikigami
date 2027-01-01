// The notes that the user's AI keeps with memory-use, for the page of memory in the Mac app: to start them with one press, only
// on this computer, and to sync them to a private repository of the user later. Everything is done by memory-use itself. Signing
// in to GitHub and making the repository there is left to the user.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { bodyOf, folder, read, sources, webMemory, type Existing, type Found, type Source } from "./notes-import.ts";
import { byUse, getGh, type Fault } from "./recommended.ts";
import { saidBy } from "./said.ts";
import { ready } from "./keep-tools.ts";
import type { Feature } from "./tool-needs.ts";
import { toolEnv, type Asks } from "./tools.ts";
import SHIPPED from "./tools-list.json";
import type { Locale } from "./i18n.ts";

type Env = NodeJS.ProcessEnv;
type Said = { code: number | null; out: string; err: string };
type Ended = "gone" | "failed" | undefined;
export interface NotesDeps {
  /** memory-use can run on this computer at all. */
  fits: boolean;
  /** Runs memory-use; null where it is not installed. */
  run: (args: string[], ms: number, input?: string) => Promise<Said | null>;
  /** Apple's own git and python3 are missing, which memory-use needs. */
  lacks: () => Promise<boolean>;
  /** Shows the window of Apple that installs them. */
  askApple: () => Promise<unknown>;
  /** `by`: a feature wants the newer one, not the user. Then it is left alone where updates are off. */
  put: (upgrade: boolean, by?: Feature) => Promise<Fault | undefined>;
  /** GitHub's own program; null where it is not installed. */
  gh: (args: string[], ms: number) => Promise<Said | null>;
  getGh: () => Promise<Fault | undefined>;
  /** Signs in: hands over the code to type in on the web, and is true once GitHub agreed. */
  login: (code: (c: string) => void, signal: AbortSignal) => Promise<boolean>;
  open: (what: string) => Promise<unknown>;
  /** Where the notes are may have changed. */
  moved: () => void;
  now: () => number;
  wait: (ms: number) => Promise<unknown>;
}
/** How the notes stand, as `memory-use status --json` has it. */
interface Status { dir: string; mode: "none" | "local" | "synced"; repo: string | null; notes: number; last_sync: string | null; waiting: number; problem: string | null }
export type Doing = "apple" | "install" | "update" | "start" | "gh" | "login" | "repos" | "create" | "connect" | "sync" | "read" | "import" | "undo";
type Trouble = { what: Doing | "folder" | "web"; why?: "public" | "secret" | "login" | "offline" | "download"; /** What the program said, where there is no why. */ said?: string };
/** An import that was made: its notes have keys that begin with import/<id>/. */
interface Batch { id: string; count: number }

const AGE_MS = 20_000, APPLE_MS = 30 * 60_000, MADE_MS = 15 * 60_000, STEP_MS = 5_000;
const NEW = "https://github.com/new?visibility=private&name=";

async function run(bin: string | null, args: string[], env: Env, ms: number, signal?: AbortSignal, heard?: (text: string) => void, input?: string): Promise<Said | null> {
  if (bin === null) return null;
  try {
    const p = Bun.spawn([bin, ...args], { env, cwd: env.HOME || homedir(), stdin: input === undefined ? "ignore" : new Blob([input]), stdout: "pipe", stderr: "pipe", timeout: ms, windowsHide: true, ...(signal ? { signal } : {}) });
    const read = async (from: ReadableStream<Uint8Array>) => { let all = ""; const d = new TextDecoder(); for await (const part of from as unknown as AsyncIterable<Uint8Array>) { all += d.decode(part, { stream: true }); heard?.(all); } return all; };
    const [out, err, code] = await Promise.all([read(p.stdout), read(p.stderr), p.exited]);
    return { code, out, err };
  } catch (e) { return { code: null, out: "", err: e instanceof Error ? e.message : "" }; }
}
/** The code that gh prints for the page where the user signs in. */
export const codeIn = (text: string): string | undefined => /\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/.exec(text)?.[0];

export function notesDeps(env: Env = process.env, moved: () => void = () => {}): NotesDeps {
  const full: Env = { ...toolEnv(env), MEMORY_USE_NO_UPDATE_CHECK: "1", GH_PROMPT_DISABLED: "1", GIT_TERMINAL_PROMPT: "0" };
  const bin = (name: string) => Bun.which(name, { PATH: full.PATH! }), mac = process.platform === "darwin";
  return {
    fits: SHIPPED.tools.find((t) => t.name === "memory-use")?.platforms.includes(process.platform + "-" + process.arch) === true,
    run: (args, ms, input) => run(bin("memory-use"), args, full, ms, undefined, undefined, input),
    lacks: async () => {
      const at = ["git", "python3"].map(bin);
      if (at.includes(null)) return true;
      // Those of the system only show the window until Apple's tools are there.
      return mac && at.some((p) => p!.startsWith("/usr/bin/")) && (await run("/usr/bin/xcode-select", ["-p"], full, 10_000))?.code !== 0;
    },
    askApple: async () => (mac ? run("/usr/bin/xcode-select", ["--install"], full, 20_000) : null),
    put: async (upgrade, by) => by ? (await ready(by, env) ? "failed" : undefined) : byUse("memory-use", env, undefined, upgrade ? "upgrade" : "install"),
    gh: (args, ms) => run(bin("gh"), args, full, ms),
    getGh: () => getGh(env),
    login: async (code, signal) => {
      let told = false;
      const r = await run(bin("gh"), ["auth", "login", "--hostname", "github.com", "--git-protocol", "https", "--web", "--skip-ssh-key"], full, 15 * 60_000, signal, (text) => {
        const c = told ? undefined : codeIn(text);
        if (c) { told = true; code(c); }
      });
      return r?.code === 0;
    },
    open: async (what) => run(mac ? "/usr/bin/open" : bin(process.platform === "win32" ? "explorer.exe" : "xdg-open"), [what], full, 20_000),
    moved, now: Date.now, wait: (ms) => Bun.sleep(ms),
  };
}

const WORDS: Record<Locale, { start: (apple: boolean, install: boolean) => string; gh: string; made: (n: number) => string; to: (repo: string, n: number) => string }> = {
  zh: {
    start: (apple, install) => [apple && "这台电脑还没有 git 和 python3，苹果会弹出它自己的安装窗口，要你点一下「安装」。下载要几分钟，装完会自动接着做。", install && "会装 memory-use：一个程序，和一份给 Claude Code 和 Codex 看的用法。来源：https://github.com/leeguooooo/memory-use", "笔记建在这台电脑的一个文件夹里。不用注册，内容不会传出去。"].filter(Boolean).join("\n\n"),
    gh: "先装 GitHub 官方的小程序 gh（约 14 MB），再到 GitHub 网页上登录。来源：https://github.com/cli/cli",
    made: (n) => "会打开 GitHub 的新建页面，「私有」已经选好，你点一下创建。式神看到新仓库后，把这台电脑上的 " + n + " 条笔记放进去，以后每 15 分钟同步一次。",
    to: (repo, n) => "这台电脑上的 " + n + " 条笔记会放进 " + repo + "，以后每 15 分钟同步一次。仓库里原来的笔记都保留。",
  },
  en: {
    start: (apple, install) => [apple && "This computer has no git and python3 yet. Apple shows a window of its own to install them, where you press Install. The download takes a few minutes, and then it goes on by itself.", install && "Installs memory-use: a program, and instructions for Claude Code and Codex. Source: https://github.com/leeguooooo/memory-use", "The notes go into a folder on this computer. No account is needed, and nothing leaves it."].filter(Boolean).join("\n\n"),
    gh: "First gh is installed, GitHub's own small program (about 14 MB). Then you sign in on GitHub's page. Source: https://github.com/cli/cli",
    made: (n) => "GitHub opens with a new private repository filled in, and you press Create. Once Shikigami sees it, the notes on this computer (" + n + ") go there, and they are synced every 15 minutes.",
    to: (repo, n) => "The notes on this computer (" + n + ") go to " + repo + ", and they are synced every 15 minutes. Notes that are already there stay.",
  },
  ja: {
    start: (apple, install) => [apple && "このパソコンには git と python3 がまだありません。Apple のインストール画面が出るので「インストール」を押してください。数分かかり、終わると自動で続きます。", install && "memory-use を入れます。プログラムと、Claude Code と Codex 向けの使い方です。入手元：https://github.com/leeguooooo/memory-use", "メモはこのパソコンのフォルダに保存します。登録は不要で、外には送りません。"].filter(Boolean).join("\n\n"),
    gh: "先に GitHub 公式の小さなプログラム gh（約 14 MB）を入れ、そのあと GitHub のページでログインします。入手元：https://github.com/cli/cli",
    made: (n) => "GitHub の新規作成ページを開きます。「非公開」は選んであるので、作成を押してください。リポジトリができると、このパソコンのメモ " + n + " 件を入れ、以後 15 分ごとに同期します。",
    to: (repo, n) => "このパソコンのメモ " + n + " 件を " + repo + " に入れ、以後 15 分ごとに同期します。リポジトリに元からあるメモはそのまま残ります。",
  },
  es: {
    start: (apple, install) => [apple && "Este equipo aún no tiene git ni python3. Apple muestra su propia ventana para instalarlos: pulsa Instalar. Tarda unos minutos y luego sigue solo.", install && "Instala memory-use: un programa e instrucciones para Claude Code y Codex. Origen: https://github.com/leeguooooo/memory-use", "Las notas van a una carpeta de este equipo. No hace falta cuenta y nada sale de él."].filter(Boolean).join("\n\n"),
    gh: "Primero se instala gh, el pequeño programa de GitHub (unos 14 MB). Después entras en la página de GitHub. Origen: https://github.com/cli/cli",
    made: (n) => "Se abre GitHub con un repositorio privado ya rellenado y pulsas Crear. Cuando Shikigami lo vea, pondrá allí las notas de este equipo (" + n + ") y las sincronizará cada 15 minutos.",
    to: (repo, n) => "Las notas de este equipo (" + n + ") irán a " + repo + " y se sincronizarán cada 15 minutos. Las que ya estén allí se quedan.",
  },
};

/** What the user names as a repository: owner/name, its page on GitHub, or an address for git. */
export function repoIn(text: string): string | undefined {
  const t = text.trim(), web = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i.exec(t)?.[1];
  if (web) return web;
  if (/^[A-Za-z0-9][\w.-]*\/[\w.-]+$/.test(t)) return t;
  // An address with a password in it would end up in a file.
  return /^(?:https:\/\/[^\s@]+|ssh:\/\/\S+|git@[\w.-]+:\S+)$/.test(t) ? t : undefined;
}
/** One from before it had this command. */
const unknown = (r: Said): boolean => r.code === 2 && /invalid choice|unrecognized arguments/i.test(r.err);
const sayOf = (r: Said | null): string => saidBy(r?.err || r?.out || "") || (r === null ? "" : r.code === null ? "no answer" : "exit " + r.code);
const whyNot = (text: string): Trouble["why"] => (/is public/i.test(text) ? "public" : /possible secrets/i.test(text) ? "secret" : /gh is missing or logged out|authentication failed|could not read username/i.test(text) ? "login" : /could not resolve|timed out|network is/i.test(text) ? "offline" : undefined);

export class Notes {
  private status: Status | undefined;
  /** One from before it could start without a repository. */
  private old = false;
  private here = false;
  /** It is there and gave no answer that can be read, and nothing is known from before: what it said. */
  private bad: string | undefined;
  private read = 0;
  private looking: Promise<void> | undefined;
  private doing: Doing | undefined;
  private code = "";
  private trouble: Trouble | undefined;
  private repos: { name: string; empty: boolean }[] | undefined;
  private stop: AbortController | undefined;
  private batches: Batch[] = [];
  private from: Source[] | undefined;
  private found: Found | undefined;
  private group = "";
  /** How the last import or its undoing ended. */
  private ended: { added?: number; removed?: number; kept?: string[]; left?: number } | undefined;
  changed: () => void = () => {};
  constructor(private deps: NotesDeps, private env: Env = process.env, private home = homedir()) {}

  /** Asks memory-use, which reads only this computer for that. One look at a time. */
  look(): Promise<void> { return (this.looking ??= this.lookNow().finally(() => { this.looking = undefined; this.read = this.deps.now(); this.changed(); })); }
  private async lookNow(): Promise<void> {
    if (!this.deps.fits) return;
    const r = await this.deps.run(["status", "--json"], 30_000);
    this.here = r !== null; this.old = false; this.bad = undefined;
    if (r === null) { this.status = undefined; return; }
    try {
      const s = JSON.parse(r.out) as Status;
      if (!["none", "local", "synced"].includes(s.mode)) throw Error("mode");
      this.status = s;
      this.batches = s.mode === "none" ? [] : batchesOf(await this.notes());
    } catch {
      // argparse says so of a command that it does not know. Anything else is a bad moment: what was known stays.
      if (unknown(r)) { this.old = true; this.status = undefined; } else if (!this.status) this.bad = sayOf(r);
    }
  }
  /** Only here, and how many: for the one reminder that they are nowhere else. */
  async alone(): Promise<number> { await this.look(); return this.status?.mode === "local" ? this.status.notes : 0; }

  view(): object | undefined {
    if (!this.deps.fits) return undefined;
    const s = this.status, home = homedir();
    const state = this.read === 0 ? "looking" : this.old ? "old" : this.bad !== undefined ? "failed" : !this.here || !s || s.mode === "none" ? "none" : s.mode;
    return {
      state, ...(this.bad ? { said: this.bad } : {}), ...(this.doing ? { doing: this.doing } : {}), ...(this.code ? { code: this.code } : {}), ...(this.trouble ? { trouble: this.trouble } : {}), ...(this.repos ? { picking: true, repos: this.repos } : {}),
      ...(this.batches.length > 0 ? { batches: this.batches } : {}), ...(this.ended ? { ended: this.ended } : {}), ...(this.from ? { import: this.showImport() } : {}),
      ...(s && s.mode !== "none" ? { dir: s.dir.startsWith(home + "/") ? "~" + s.dir.slice(home.length) : s.dir, count: s.notes, repo: s.repo ?? "", waiting: s.waiting, problem: s.problem ?? "", ...(s.last_sync && !Number.isNaN(Date.parse(s.last_sync)) ? { last: new Date(s.last_sync).toISOString() } : {}) } : {}),
    };
  }

  // ---- what the user presses ----

  async act(verb: string, words: string, l: Locale): Promise<Ended | Asks> {
    const w = WORDS[l], n = this.status?.notes ?? 0;
    if (verb === "me-look") { if (!this.doing && (this.bad !== undefined || this.deps.now() - this.read > AGE_MS)) void this.look(); return undefined; }
    if (verb === "me-calm") { this.trouble = undefined; this.repos = undefined; this.ended = undefined; this.changed(); return undefined; }
    if (verb === "me-stop") { this.stop?.abort(); return undefined; }
    if (verb === "me-open") {
      if (!this.status || !existsSync(this.status.dir)) return "gone";
      await this.deps.open(this.status.dir);
      return undefined;
    }
    if (this.doing) return "failed"; // the page has no button for it then
    if (verb === "me-start") {
      await this.look();
      if (this.status && this.status.mode !== "none") return undefined; // set up meanwhile, or long ago: it shows now
      const apple = await this.deps.lacks();
      return { name: "memory-use", detail: w.start(apple, !this.here), do: async () => { void this.begin(); return undefined; } };
    }
    if (verb === "me-update") { void this.work("update", async () => { const f = await this.deps.put(true); return f && { what: "update", ...(f === "download" ? { why: f } : {}) }; }); return undefined; }
    if (!this.status || this.status.mode === "none") return "gone";
    if (verb === "me-sync") { void this.sync(); return undefined; }
    if (verb.startsWith("me-in-")) return this.bring(verb.slice(6), words, l);
    if (this.status.mode !== "local") return "gone";
    if (verb === "me-hub") {
      if ((await this.deps.gh(["--version"], 15_000)) === null) return { name: "gh", detail: w.gh, do: async () => { void this.choose(); return undefined; } };
      void this.choose();
      return undefined;
    }
    if (verb === "me-new") return { name: "GitHub", detail: w.made(n), do: async () => { void this.create(); return undefined; } };
    if (verb === "me-connect") {
      const repo = repoIn(words);
      if (repo === undefined) return "gone";
      return { name: repo, detail: w.to(repo, n), do: async () => { void this.connect(repo); return undefined; } };
    }
    return "gone";
  }

  /** One thing at a time; what it says went wrong stays on the page. */
  private async work(doing: Doing, fn: (signal: AbortSignal) => Promise<Trouble | undefined>): Promise<void> {
    if (this.doing) return;
    this.doing = doing; this.trouble = undefined; this.stop = new AbortController();
    this.changed();
    const { signal } = this.stop;
    let bad: Trouble | undefined;
    try { bad = await fn(signal); } catch { bad = { what: this.doing }; }
    this.code = ""; this.stop = undefined;
    this.deps.moved();
    await this.look();
    this.doing = undefined;
    if (bad && !signal.aborted) this.trouble = bad;
    this.changed();
  }
  private step(doing: Doing): void { this.doing = doing; this.changed(); }

  private begin(): Promise<void> {
    return this.work("install", async (signal) => {
      if (await this.deps.lacks()) {
        this.step("apple");
        await this.deps.askApple();
        for (const until = this.deps.now() + APPLE_MS; await this.deps.lacks(); await this.deps.wait(STEP_MS)) if (signal.aborted || this.deps.now() > until) return { what: "apple" };
      }
      let had = await this.deps.run(["status", "--json"], 30_000);
      if (had === null || unknown(had)) {
        this.step("install");
        const f = await this.deps.put(had !== null);
        if (f) return { what: "install", ...(f === "download" ? { why: f } : {}) };
      }
      this.step("start");
      had = await this.deps.run(["init", "--local", "--yes"], 120_000);
      // What it ends with also counts other things that are not in order. Whether there are notes now is what matters.
      await this.look();
      if (!this.status || this.status.mode === "none") return { what: "start", ...(had?.code !== 0 ? { said: sayOf(had) } : {}) };
      const from = sources(this.env, this.home); // asked at once, so that nobody has to look for it
      if (from.length > 0) this.from = from;
      return undefined;
    });
  }
  private sync(): Promise<void> {
    return this.work("sync", async (signal) => {
      const why = this.status?.problem;
      if (why === "login") { const bad = await this.signIn(signal, true); if (bad || signal.aborted) return bad; this.step("sync"); }
      const r = await this.deps.run(["autosync", ["off", "stopped"].includes(why ?? "") ? "on" : "run"], 180_000);
      // Why it did not work is in the state that memory-use keeps, and shows from there.
      return r === null ? { what: "sync" } : undefined;
    });
  }
  private async signIn(signal: AbortSignal, anew = false): Promise<Trouble | undefined> {
    if ((await this.deps.gh(["--version"], 15_000)) === null) {
      this.step("gh");
      const f = await this.deps.getGh();
      if (f) return { what: "gh", ...(f === "download" ? { why: f } : {}) };
    }
    if ((await this.deps.gh(["api", "user", "--jq", ".login"], 30_000))?.code === 0) return undefined;
    if (!anew && (await this.deps.gh(["auth", "token", "--hostname", "github.com"], 15_000))?.code === 0 && !(await this.reaches())) return { what: "login", why: "offline" };
    this.step("login");
    const ok = await this.deps.login((code) => { this.code = code; this.changed(); void this.deps.open("https://github.com/login/device"); }, signal);
    this.code = "";
    return ok ? undefined : { what: "login" };
  }
  /** GitHub answers, whoever asks. */
  private async reaches(): Promise<boolean> { const r = await this.deps.gh(["api", "zen"], 20_000); return r !== null && (r.code === 0 || /HTTP \d/.test(r.err)); }
  private async mine(): Promise<{ name: string; empty: boolean }[] | undefined> {
    const r = await this.deps.gh(["repo", "list", "--visibility", "private", "--source", "--no-archived", "--limit", "200", "--json", "nameWithOwner,isEmpty"], 60_000);
    if (r?.code !== 0) return undefined;
    try { return (JSON.parse(r.out) as { nameWithOwner: string; isEmpty: boolean }[]).map((x) => ({ name: x.nameWithOwner, empty: x.isEmpty })); } catch { return undefined; }
  }
  private choose(): Promise<void> {
    return this.work("repos", async (signal) => {
      const bad = await this.signIn(signal);
      if (bad || signal.aborted) return bad;
      this.step("repos");
      const list = await this.mine();
      if (!list) return { what: "repos" };
      // The likely ones first; after that as GitHub has them, the latest first.
      const likely = (x: { name: string; empty: boolean }) => Number(/memory|note|笔记|记忆/i.test(x.name.split("/")[1]!)) * 2 + Number(x.empty);
      this.repos = list.sort((a, b) => likely(b) - likely(a));
      return undefined;
    });
  }
  /** The user makes it on GitHub's page. The first new and empty one is it. */
  private create(): Promise<void> {
    return this.work("create", async (signal) => {
      const had = await this.mine();
      if (!had) return { what: "repos" };
      const names = new Set(had.map((x) => x.name));
      let name = "my-notes";
      for (let i = 2; [...names].some((x) => x.split("/")[1]!.toLowerCase() === name); i++) name = "my-notes-" + i;
      await this.deps.open(NEW + name);
      for (const until = this.deps.now() + MADE_MS; this.deps.now() < until && !signal.aborted; ) {
        await this.deps.wait(STEP_MS);
        const made = (await this.mine())?.find((x) => x.empty && !names.has(x.name));
        if (made && !signal.aborted) { this.step("connect"); return this.bind(made.name); }
      }
      return { what: "create" };
    });
  }
  private connect(repo: string): Promise<void> { return this.work("connect", () => this.bind(repo)); }
  private async bind(repo: string): Promise<Trouble | undefined> {
    const r = await this.deps.run(["init", "--repo", repo, "--yes"], 300_000);
    await this.look();
    if (this.status?.mode === "synced") { this.repos = undefined; return undefined; }
    const why = whyNot(r?.err ?? "");
    return { what: "connect", ...(why ? { why } : { said: sayOf(r) }) };
  }

  // ---- bringing in what other AIs know ----

  private async notes(): Promise<{ path: string; title: string; key: string | null }[]> {
    const r = await this.deps.run(["notes", "--json"], 60_000);
    try { return JSON.parse(r?.out ?? "[]"); } catch { return []; }
  }
  private showImport(): object {
    const f = this.found, out = { sources: this.from!.map((s) => ({ id: s.id, kind: s.kind, count: s.count, on: s.on, ...(s.at ? { name: s.at.split(/[\\/]/).pop() } : {}) })) };
    if (!f) return out;
    const lost = (x: Record<string, number>) => Object.entries(x).map(([from, count]) => ({ from, count }));
    return {
      ...out, read: true, ticked: chosen(f).length, merged: f.merged, already: f.already, long: f.long, secrets: lost(f.secrets), personal: lost(f.personal),
      groups: f.groups.map((g) => { const of = f.entries.filter((e) => e.group === g.id); return { ...g, count: of.length, on: of.filter((e) => e.on).length }; }), open: this.group,
      entries: f.entries.filter((e) => e.group === this.group).slice(0, SHOWN).map((e) => ({ id: e.id, title: e.title, on: e.on, why: e.why ?? "" })),
      conflicts: f.conflicts.map((c) => ({ id: c.entry.id, title: c.title, path: c.path, old: c.old.slice(0, 400), new: c.entry.body.slice(0, 400), pick: c.pick })),
    };
  }
  private async bring(verb: string, words: string, l: Locale): Promise<Ended | Asks> {
    const w = BRING[l], f = this.found;
    const plus = (s: Source) => { this.from = [...(this.from ?? sources(this.env, this.home)).filter((x) => x.id !== s.id), s]; this.found = undefined; this.trouble = undefined; };
    switch (verb) {
      case "look": this.from = sources(this.env, this.home); this.found = undefined; this.ended = undefined; this.trouble = undefined; break;
      case "shut": this.from = this.found = undefined; this.trouble = undefined; break;
      case "back": this.found = undefined; break;
      case "from": { const s = this.from?.find((x) => x.id === words); if (!s) return "gone"; s.on = !s.on; break; }
      case "folder": { const s = folder(words); if (s) plus(s); else this.trouble = { what: "folder" }; break; }
      case "web": { const text = await webMemory(words); if (text) plus({ id: "web", kind: "web", count: 1, on: true, at: words, text }); else this.trouble = { what: "web" }; break; }
      case "paste": if (!words.trim()) return "gone"; plus({ id: "paste", kind: "paste", count: 1, on: true, text: words }); break;
      case "read": if (!this.from?.some((s) => s.on)) return "gone"; void this.readThem(); return undefined;
      case "open": this.group = this.group === words ? "" : words; break;
      case "all": case "group": {
        const of = f?.entries.filter((e) => e.group === words) ?? [];
        if (of.length === 0) return "gone";
        // One press takes what is likely wanted, the next one nothing.
        const none = of.every((e) => !e.on), usual = of.filter((e) => !e.why);
        for (const e of of) e.on = verb === "all" || (none && (usual.length === 0 || !e.why));
        break;
      }
      case "one": { const e = f?.entries.find((x) => x.id === words); if (!e) return "gone"; e.on = !e.on; break; }
      case "pick": { const [id, pick] = words.split(":"), c = f?.conflicts.find((x) => x.entry.id === id); if (!c || !["old", "new", "both"].includes(pick!)) return "gone"; c.pick = pick as typeof c.pick; break; }
      case "take": { const n = f ? chosen(f).length : 0; return n === 0 ? "gone" : { name: String(n), detail: w.take(this.status?.repo ?? ""), do: async () => { void this.save(); return undefined; } }; }
      case "undo": { const b = this.batches.find((x) => x.id === words); return b ? { name: String(b.count), detail: w.undo, do: async () => { void this.undo(b.id); return undefined; } } : "gone"; }
      default: return "gone";
    }
    this.changed();
    return undefined;
  }
  private readThem(): Promise<void> {
    return this.work("read", async () => {
      if ((await this.deps.run(["note", "--batch", "--dry-run"], 30_000, "[]"))?.code !== 0) {
        this.step("update");
        const f = await this.deps.put(true, "notes-import");
        if (f || (await this.deps.run(["note", "--batch", "--dry-run"], 30_000, "[]"))?.code !== 0) return { what: "update", ...(f === "download" ? { why: f } : {}) };
        this.step("read");
      }
      const there: Existing[] = [];
      for (const x of await this.notes()) there.push({ ...x, body: bodyOf(await readFile(join(this.status!.dir, x.path), "utf8").catch(() => "")) });
      const f = await read(this.from!, there, this.env, this.home);
      // memory-use knows what a password or a key looks like, also the ones that the user told it about.
      const all = [...f.entries, ...f.conflicts.map((c) => c.entry)], said = await this.batch(all, "check", ["--dry-run"]);
      if (!said) return { what: "read" };
      const out = new Map(said.map((r) => [r.key!.split("/").pop(), r.outcome]));
      for (const e of all) if (out.get(e.id) === "secret") f.secrets[e.from] = (f.secrets[e.from] ?? 0) + 1; else if (out.get(e.id) !== "created") f.long++;
      const fine = (e: { id: string }) => out.get(e.id) === "created";
      f.entries = f.entries.filter(fine); f.conflicts = f.conflicts.filter((c) => fine(c.entry));
      f.groups = f.groups.filter((g) => f.entries.some((e) => e.group === g.id));
      this.found = f; this.group = "";
      return undefined;
    });
  }
  private async batch(list: (Found["entries"][number] & { replaces?: string })[], id: string, more: string[]): Promise<{ key: string | null; outcome: string }[] | undefined> {
    const items = list.map((e) => ({ title: e.title, body: e.body, key: "import/" + id + "/" + e.id, ...(e.from ? { source: e.from.slice(0, 290) } : {}), ...(e.date ? { date: e.date } : {}), ...(e.replaces ? { replaces: e.replaces } : {}) }));
    const r = await this.deps.run(["note", "--batch", ...more], 15 * 60_000, JSON.stringify(items));
    try { return r?.code === 0 ? JSON.parse(r.out) : undefined; } catch { return undefined; }
  }
  private save(): Promise<void> {
    return this.work("import", async () => {
      const list = chosen(this.found!), id = stamp(this.deps.now()), said = await this.batch(list, id, ["--folder", "import-" + id]);
      if (!said) return { what: "import" };
      const added = said.filter((r) => r.outcome === "created").length;
      this.ended = { added, left: list.length - added };
      this.from = this.found = undefined;
      return undefined;
    });
  }
  private undo(id: string): Promise<void> {
    return this.work("undo", async () => {
      const names = new Map((await this.notes()).map((x) => [x.path, x.title])), r = await this.deps.run(["forget", "--prefix", "import/" + id + "/"], 15 * 60_000);
      if (r?.code !== 0) return { what: "undo" };
      const said = JSON.parse(r.out) as { path: string; outcome: string }[], kept = said.filter((x) => x.outcome === "kept");
      this.ended = { removed: said.length - kept.length, kept: kept.map((x) => names.get(x.path) ?? x.path) };
      return undefined;
    });
  }
}
const SHOWN = 300;
const chosen = (f: Found) => [...f.entries.filter((e) => e.on), ...f.conflicts.filter((c) => c.pick !== "old").map((c) => ({ ...c.entry, ...(c.pick === "new" ? { replaces: c.path } : {}) }))];
const stamp = (t: number): string => { const d = new Date(t), p = (n: number) => String(n).padStart(2, "0"); return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()); };
function batchesOf(notes: { key: string | null }[]): Batch[] {
  const n = new Map<string, number>();
  for (const x of notes) { const id = /^import\/(\d{8}-\d{6})\//.exec(x.key ?? "")?.[1]; if (id) n.set(id, (n.get(id) ?? 0) + 1); }
  return [...n].map(([id, count]) => ({ id, count })).sort((a, b) => b.id.localeCompare(a.id)).slice(0, 5);
}
const BRING: Record<Locale, { take: (repo: string) => string; undo: string }> = {
  zh: { take: (r) => "原来的文件不动。以后想撤回，在这一页点一下就行。" + (r ? "\n\n笔记会同步到 " + r + "。撤回以后，仓库的历史里还留着。" : ""), undo: "这次导入的笔记会去掉，被替换的旧笔记恢复。你改过的留着。原来的文件不受影响。" },
  en: { take: (r) => "The original files stay as they are. You can take the import back on this page." + (r ? "\n\nThe notes are synced to " + r + ". Its history keeps them even after you take them back." : ""), undo: "The notes of this import go, and the notes they replaced hold again. What you edited stays. The original files are not touched." },
  ja: { take: (r) => "元のファイルはそのままです。あとからこのページで取り消せます。" + (r ? "\n\nメモは " + r + " に同期されます。取り消しても、リポジトリの履歴には残ります。" : ""), undo: "この取り込みで入れたメモを消し、置き換えた元のメモを戻します。編集したものは残ります。元のファイルには触れません。" },
  es: { take: (r) => "Los archivos originales no cambian. Puedes deshacer la importación en esta página." + (r ? "\n\nLas notas se sincronizan con " + r + ". Su historial las conserva aunque la deshagas." : ""), undo: "Se quitan las notas de esta importación y vuelven las que sustituyeron. Lo que editaste se queda. Los archivos originales no se tocan." },
};
