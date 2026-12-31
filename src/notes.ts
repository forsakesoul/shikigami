// The notes that the user's AI keeps with memory-use, for the page of memory in the Mac app: to start them with one press, only
// on this computer, and to sync them to a private repository of the user later. Everything is done by memory-use itself. Signing
// in to GitHub and making the repository there is left to the user.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { byUse, getGh, type Fault } from "./recommended.ts";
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
  run: (args: string[], ms: number) => Promise<Said | null>;
  /** Apple's own git and python3 are missing, which memory-use needs. */
  lacks: () => Promise<boolean>;
  /** Shows the window of Apple that installs them. */
  askApple: () => Promise<unknown>;
  put: (upgrade: boolean) => Promise<Fault | undefined>;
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
export type Doing = "apple" | "install" | "update" | "start" | "gh" | "login" | "repos" | "create" | "connect" | "sync";
type Trouble = { what: Doing; why?: "public" | "secret" | "login" | "offline" | "download" };

const AGE_MS = 20_000, APPLE_MS = 30 * 60_000, MADE_MS = 15 * 60_000, STEP_MS = 5_000;
const NEW = "https://github.com/new?visibility=private&name=";

async function run(bin: string | null, args: string[], env: Env, ms: number, signal?: AbortSignal, heard?: (text: string) => void): Promise<Said | null> {
  if (bin === null) return null;
  try {
    const p = Bun.spawn([bin, ...args], { env, cwd: env.HOME || homedir(), stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout: ms, windowsHide: true, ...(signal ? { signal } : {}) });
    const read = async (from: ReadableStream<Uint8Array>) => { let all = ""; const d = new TextDecoder(); for await (const part of from as unknown as AsyncIterable<Uint8Array>) { all += d.decode(part, { stream: true }); heard?.(all); } return all; };
    const [out, err, code] = await Promise.all([read(p.stdout), read(p.stderr), p.exited]);
    return { code, out, err };
  } catch { return { code: null, out: "", err: "" }; }
}
/** The code that gh prints for the page where the user signs in. */
export const codeIn = (text: string): string | undefined => /\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/.exec(text)?.[0];

export function notesDeps(env: Env = process.env, moved: () => void = () => {}): NotesDeps {
  const full: Env = { ...toolEnv(env), MEMORY_USE_NO_UPDATE_CHECK: "1", GH_PROMPT_DISABLED: "1", GIT_TERMINAL_PROMPT: "0" };
  const bin = (name: string) => Bun.which(name, { PATH: full.PATH! }), mac = process.platform === "darwin";
  return {
    fits: SHIPPED.tools.find((t) => t.name === "memory-use")?.platforms.includes(process.platform + "-" + process.arch) === true,
    run: (args, ms) => run(bin("memory-use"), args, full, ms),
    lacks: async () => {
      const at = ["git", "python3"].map(bin);
      if (at.includes(null)) return true;
      // Those of the system only show the window until Apple's tools are there.
      return mac && at.some((p) => p!.startsWith("/usr/bin/")) && (await run("/usr/bin/xcode-select", ["-p"], full, 10_000))?.code !== 0;
    },
    askApple: async () => (mac ? run("/usr/bin/xcode-select", ["--install"], full, 20_000) : null),
    put: (upgrade) => byUse("memory-use", env, undefined, upgrade ? "upgrade" : "install"),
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
const whyNot = (text: string): Trouble["why"] => (/is public/i.test(text) ? "public" : /possible secrets/i.test(text) ? "secret" : /gh is missing or logged out|authentication failed|could not read username/i.test(text) ? "login" : /could not resolve|timed out|network is/i.test(text) ? "offline" : undefined);

export class Notes {
  private status: Status | undefined;
  /** One from before it could start without a repository. */
  private old = false;
  private here = false;
  private read = 0;
  private looking: Promise<void> | undefined;
  private doing: Doing | undefined;
  private code = "";
  private trouble: Trouble | undefined;
  private repos: { name: string; empty: boolean }[] | undefined;
  private stop: AbortController | undefined;
  changed: () => void = () => {};
  constructor(private deps: NotesDeps) {}

  /** Asks memory-use, which reads only this computer for that. One look at a time. */
  look(): Promise<void> { return (this.looking ??= this.lookNow().finally(() => { this.looking = undefined; this.read = this.deps.now(); this.changed(); })); }
  private async lookNow(): Promise<void> {
    if (!this.deps.fits) return;
    const r = await this.deps.run(["status", "--json"], 30_000);
    this.here = r !== null; this.old = false;
    if (r === null) { this.status = undefined; return; }
    try {
      const s = JSON.parse(r.out) as Status;
      if (!["none", "local", "synced"].includes(s.mode)) throw Error("mode");
      this.status = s;
    } catch {
      // argparse ends with 2 for a command that it does not know. Anything else is a bad moment: what was known stays.
      if (r.code === 2) { this.old = true; this.status = undefined; }
    }
  }
  /** Only here, and how many: for the one reminder that they are nowhere else. */
  async alone(): Promise<number> { await this.look(); return this.status?.mode === "local" ? this.status.notes : 0; }

  view(): object | undefined {
    if (!this.deps.fits) return undefined;
    const s = this.status, home = homedir();
    const state = this.read === 0 ? "looking" : this.old ? "old" : !this.here || !s || s.mode === "none" ? "none" : s.mode;
    return {
      state, ...(this.doing ? { doing: this.doing } : {}), ...(this.code ? { code: this.code } : {}), ...(this.trouble ? { trouble: this.trouble } : {}), ...(this.repos ? { picking: true, repos: this.repos } : {}),
      ...(s && s.mode !== "none" ? { dir: s.dir.startsWith(home + "/") ? "~" + s.dir.slice(home.length) : s.dir, count: s.notes, repo: s.repo ?? "", waiting: s.waiting, problem: s.problem ?? "", ...(s.last_sync && !Number.isNaN(Date.parse(s.last_sync)) ? { last: new Date(s.last_sync).toISOString() } : {}) } : {}),
    };
  }

  // ---- what the user presses ----

  async act(verb: string, words: string, l: Locale): Promise<Ended | Asks> {
    const w = WORDS[l], n = this.status?.notes ?? 0;
    if (verb === "me-look") { if (!this.doing && this.deps.now() - this.read > AGE_MS) void this.look(); return undefined; }
    if (verb === "me-calm") { this.trouble = undefined; this.repos = undefined; this.changed(); return undefined; }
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
      if (had === null || had.code === 2) {
        this.step("install");
        const f = await this.deps.put(had !== null);
        if (f) return { what: "install", ...(f === "download" ? { why: f } : {}) };
      }
      this.step("start");
      had = await this.deps.run(["init", "--local", "--yes"], 120_000);
      // What it ends with also counts other things that are not in order. Whether there are notes now is what matters.
      await this.look();
      return this.status && this.status.mode !== "none" ? undefined : { what: "start" };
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
    return { what: "connect", ...(why ? { why } : {}) };
  }
}
