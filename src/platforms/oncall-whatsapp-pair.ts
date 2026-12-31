// Linking WhatsApp from the window of the app, step by step (oncall-join.ts): what it means, the user's yes, the program,
// the code to scan. wacli makes a new code every so often, so the window asks for it again and again.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import type { Locale } from "../i18n.ts";
import type { Step } from "./step.ts";
import { program, whatsappTexts } from "./whatsapp/connect.ts";
import { cannot, usable, type Lacks } from "./whatsapp/install.ts";
import { childEnv, isLinked, isObject, storeDir, wacliPath } from "./whatsapp/wacli.ts";

export interface PairDeps {
  /** What keeps wacli from running here at all. */
  lacks(): Lacks | undefined;
  program(): Promise<{ bin: string } | { lacks: Lacks }>;
  /** What wacli says; undefined: no clear answer. */
  linked(): Promise<boolean | undefined>;
  /** Deletes what an unfinished sign-in left behind. */
  clear(): void;
  start(bin: string): ChildProcess;
}
const system = (env: NodeJS.ProcessEnv): PairDeps => ({
  lacks: () => (usable(env) === null ? cannot() : undefined),
  program: () => program(env),
  linked: () => isLinked(wacliPath(env), env),
  clear: () => rmSync(storeDir(env), { recursive: true, force: true }),
  start: (bin) => { mkdirSync(storeDir(env), { recursive: true, mode: 0o700 }); return spawn(bin, ["--store", storeDir(env), "--events", "auth"], { windowsHide: true, env: childEnv(bin, env), stdio: ["ignore", "ignore", "pipe"] }); },
});

type Now = { at: "fetching" | "opening" } | { at: "code"; qr: string } | { at: "linked" } | { at: "failed"; lacks?: Lacks };
export class Pairing {
  private now?: Now;
  private child?: ChildProcess;
  private round = 0;
  /** The one before is over, and what it left is gone: two must not share a store. */
  private over: Promise<void> = Promise.resolve();
  constructor(private deps: PairDeps) {}

  async step(field: string | undefined, l: Locale): Promise<Step> {
    const w = whatsappTexts[l];
    switch (field) {
      case "start": {
        this.stop();
        await this.over;
        if (await this.deps.linked()) return { done: true, live: true, text: "" };
        const no = this.deps.lacks();
        return no ? { done: false, text: w.lacks[no] } : { done: false, next: "agree", text: w.risk };
      }
      case "agree": case "again": this.stop(); void this.begin(); break;
      case "wait": case "scan": break;
      default: this.stop(); return { done: false, text: "" };
    }
    const now = this.now;
    if (now?.at === "linked") return { done: true, live: true, text: "" };
    if (now?.at === "code") return { done: false, next: "scan", text: w.scan, qr: now.qr };
    if (now?.at === "failed" || now === undefined) return { done: false, next: "again", text: now?.lacks ? w.lacks[now.lacks] : w.again };
    return { done: false, next: "wait", text: now.at === "fetching" ? w.fetching : w.opening };
  }
  /** The window is closed, or it starts over. What is linked already goes on: it is fetching the messages. */
  stop(): void {
    this.round++;
    if (this.now?.at !== "linked") this.child?.kill("SIGTERM");
    this.child = this.now = undefined;
  }
  private async begin(): Promise<void> {
    const round = this.round, mine = () => round === this.round;
    this.now = { at: "fetching" };
    const p = await this.deps.program().catch((): { lacks: Lacks } => ({ lacks: "broken" }));
    if (!mine()) return;
    await this.over;
    if (!mine()) return;
    if ("lacks" in p) { this.now = { at: "failed", lacks: p.lacks }; return; }
    this.now = { at: "opening" };
    let child: ChildProcess;
    try { child = this.child = this.deps.start(p.bin); } catch { this.now = { at: "failed" }; return; }
    let rest = "", ended = () => {};
    this.over = new Promise((r) => { ended = r; });
    // At the end, and when it says that it is connected, the account itself decides.
    const look = async (over: boolean) => {
      const yes = await this.deps.linked().catch(() => undefined);
      // Without a clear answer it stays: somebody may have scanned.
      if (over && yes === false) try { this.deps.clear(); } catch { /* the next one writes over it */ }
      if (mine() && this.now?.at !== "linked") { if (yes) this.now = { at: "linked" }; else if (over) this.now = { at: "failed" }; }
      if (over) ended();
    };
    child.stderr!.on("data", (d: Buffer) => {
      rest += d.toString("utf8");
      const lines = rest.split("\n");
      rest = lines.pop()!.slice(-100_000);
      for (const line of lines) {
        let e: unknown;
        try { e = JSON.parse(line); } catch { continue; }
        if (!mine() || !isObject(e)) continue;
        if (e.event === "qr_code" && isObject(e.data) && typeof e.data.code === "string" && this.now?.at !== "linked") this.now = { at: "code", qr: e.data.code };
        if (e.event === "connected") void look(false);
      }
    });
    child.on("error", () => { void look(true); });
    child.on("close", () => { void look(true); });
  }
}
export const pairing = (env: NodeJS.ProcessEnv): Pairing => new Pairing(system(env));
