// On-call in a status bar: a small read-only summary, and the links that act on it (docs/oncall.md).
// A link can be opened by any web page, so one that changes something carries a code that is valid only
// for the state it was made in.
import { execFileSync, spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { selfCommand } from "../../idle.ts";
import { localeOf } from "../../i18n.ts";
import { keptAddress, type ChatSession } from "../../sessions/address.ts";
import { chatOf, hasId, unnamed } from "./no-ids.ts";
import type { Desk } from "./oncall.ts";
import type { Paused } from "./oncall-controls.ts";
import { switchAll } from "../oncall-any.ts";
import { exec, jump, openChat, type Exec } from "./oncall-jump.ts";

export const serviceLabel = "com.leeguooooo.shikigami.oncall";
export const servicePlist = (home = homedir()) => join(home, "Library", "LaunchAgents", serviceLabel + ".plist");
const barDir = (home: string) => join(home, ".cache", "claude-statusbar");
const linkApp = "Shikigami Links.app";
const appPath = (home: string) => join(home, "Applications", linkApp);
/** Where it was up to 0.31. The Mac app has this name now. */
const oldPath = (home: string) => join(home, "Applications", "Shikigami.app");
const appId = "com.leeguooooo.shikigami.links";

export interface Bar {
  v: 1;
  state: "on" | "idle" | "paused" | "down";
  all: boolean;
  people: number | null;
  groups: number | null;
  open: string | null;
  toggle: string | null;
  /** Replies are written but not sent, in every app that covers something. */
  trial?: true;
  /** By the address of a session: the chats it has in hand, a few by name and how many more there are. */
  chats?: Record<string, { list: { name: string; open: string | null }[]; more: number }>;
}
const SHOWN = 3, LONGEST = 24;

/** This desk and those of other chat apps that are set up. */
const planned = (desk: Desk): Desk[] => [desk, ...desk.others].filter((d) => d.plan());

function sign(desk: Desk, text: string): string {
  let secret = desk.get<string>("link-secret");
  if (!secret) desk.set("link-secret", (secret = randomBytes(32).toString("base64url")));
  return createHmac("sha256", secret).update(text).digest("base64url").slice(0, 32);
}
const code = (desk: Desk, action: "pause" | "resume"): string => sign(desk, [action, ...planned(desk).map((d) => d.plan().epoch)].join(" "));

interface Held { desk: Desk; chat: string; owner: string; name: string }
/** Which session has which chat in hand: it follows it, waits for an answer there, or was opened for it. */
function held(desk: Desk): Held[] {
  const out: Held[] = [];
  for (const d of new Set([desk, ...planned(desk)])) {
    const c = d.status().coverage, beside = new Set(c.separate.map((x) => x.chat));
    for (const x of c.separate) { const owner = x.owner ?? x.by; if (owner) out.push({ desk: d, chat: x.chat, owner: owner.toLowerCase(), name: x.name }); }
    for (const x of [...c.people, ...c.groups, ...c.review]) {
      const owner = beside.has(x.chat) ? undefined : keptAddress(d.get<ChatSession | null>("session:" + x.chat));
      if (owner) out.push({ desk: d, chat: x.chat, owner: owner.toLowerCase(), name: x.name });
    }
  }
  return out;
}
/** Only as long as that session has it. The link says neither the chat nor the session. */
const chatCode = (desk: Desk, x: Held): string => sign(desk, JSON.stringify(["chat", x.desk.ref, x.chat, x.owner]));
function chatsOf(desk: Desk, links: boolean): NonNullable<Bar["chats"]> {
  const out: NonNullable<Bar["chats"]> = {}, l = localeOf(desk.get("locale"));
  for (const x of held(desk)) {
    const its = (out[x.owner] ??= { list: [], more: 0 });
    if (its.list.length >= SHOWN) { its.more++; continue; }
    const is = chatOf(x.desk, x.chat), name = [...(is.name ?? (hasId(x.name) ? "" : x.name)).replace(/[\p{C}\p{Z}]+/gu, " ").trim()];
    its.list.push({ name: name.length === 0 ? unnamed(x.desk.app, is.direct !== true, l) : name.length > LONGEST ? name.slice(0, LONGEST - 1).join("") + "…" : name.join(""), open: links ? "shikigami://oncall/chat?t=" + chatCode(desk, x) : null });
  }
  return out;
}

/** No chat IDs, and names only with `chats` (`oncall bar chats`; one from before that takes the word and does nothing with it), for a status bar that shows each session its own. `links` false: nothing on this
 * Mac opens them. */
export function bar(desk: Desk, links: boolean, chats = false): Bar | null {
  if (!desk.isSetUp()) return null;
  const s = desk.status(), v = s.coverage;
  const others = planned(desk).filter((d) => d !== desk).map((d) => d.status().coverage), elsewhere = others.some((o) => o.people.length + o.groups.length > 0);
  const followed = v.separate.filter((x) => x.party && x.priority !== "manual"), direct = followed.filter((x) => x.scope === "person").length;
  const people = others.reduce((n, o) => n + o.people.length, v.people.length + direct);
  const groups = others.reduce((n, o) => n + o.groups.length, v.groups.length + followed.length - direct);
  const all = v.mode === "all";
  const state = !s.online ? "down" : (desk.plan() ? [desk] : planned(desk)).some((d) => d.get<Paused | null>("paused")) && !elsewhere ? "paused" : all || people + groups > 0 ? "on" : "idle";
  const busy = planned(desk).filter((d) => { const c = d.status().coverage; return c.mode !== "standby"; });
  const trial = busy.length > 0 && busy.every((d) => d.trial());
  const action = state === "on" ? "pause" : state === "paused" ? "resume" : undefined;
  return {
    v: 1, state, all, people, groups,
    open: links ? "shikigami://oncall/open" : null,
    toggle: links && action !== undefined ? "shikigami://oncall/" + action + "?t=" + code(desk, action) : null,
    ...(trial ? { trial } : {}), ...(chats ? { chats: chatsOf(desk, links) } : {}),
  };
}

/** The service loop asks often, so an app is read again only when it changed. */
const known = new Map<string, { file: string; ours: boolean }>();
/** Whether it is the app that takes the links. The Mac app, or anything else of that name, is left alone. */
function ours(app: string): boolean {
  const plist = join(app, "Contents", "Info.plist"), at = statSync(plist, { throwIfNoEntry: false });
  if (!at) return false;
  const file = at.ino + " " + at.mtimeMs + " " + at.size, seen = known.get(app);
  if (seen?.file === file) return seen.ours;
  const is = spawnSync("/usr/bin/plutil", ["-extract", "CFBundleIdentifier", "raw", "-o", "-", plist], { encoding: "utf8" }).stdout?.trim() === appId;
  known.set(app, { file, ours: is });
  return is;
}
export const linksWork = (home = homedir()): boolean => ours(appPath(home)) || ours(oldPath(home));

/** Tell the status bar to look again. Nothing happens where it is not installed. */
export function touchBar(home = homedir()): void {
  try { if (existsSync(barDir(home))) writeFileSync(join(barDir(home), "shikigami.dirty"), ""); } catch { /* it looks again by itself */ }
}

/** Brings up the tab of Rex that shows on-call, or opens one to look at it. */
export async function showOnCall(desk: Desk, run: Exec = exec): Promise<boolean> {
  const block = desk.get<string | null>("block");
  if (block && (await jump({ kind: "pane", block }, async () => null, run)) !== "gone") return true;
  const vars = ["PATH", "SHIKIGAMI_HOME"].filter((k) => process.env[k]).flatMap((k) => ["--env", k]);
  const out = await run("rex", "run", "--json", "--shell", "none", ...vars, "--cwd", homedir(), "--", ...selfCommand(), "lark", "oncall", "watch");
  if (out === null) return false;
  const made = (JSON.parse(out) as { block_ids?: string[] }).block_ids?.[0];
  return made !== undefined && (await jump({ kind: "pane", block: made }, async () => null, run)) !== "gone";
}

/** Run a clicked link. False: unknown, or made for a state that is over. `wechat` brings the one that on-call works with to the front. */
export async function openLink(desk: Desk, url: string, run: Exec = exec, wechat: (chat: string) => Promise<boolean> = async () => false): Promise<boolean> {
  if (url === "shikigami://oncall/open") return showOnCall(desk, run);
  const wanted = /^shikigami:\/\/oncall\/chat\?t=([A-Za-z0-9_-]{32})$/.exec(url)?.[1];
  if (wanted !== undefined) {
    const x = desk.isSetUp() ? held(desk).find((x) => chatCode(desk, x) === wanted) : undefined;
    return x !== undefined && openChat(x.desk.app, x.chat, x.desk.address(x.chat), () => wechat(x.chat), run);
  }
  const [, action, given] = /^shikigami:\/\/oncall\/(pause|resume)\?t=([A-Za-z0-9_-]{32})$/.exec(url) ?? [];
  if ((action !== "pause" && action !== "resume") || !desk.isSetUp() || given !== code(desk, action)) return false;
  if ((action === "resume") !== (bar(desk, true)?.state === "paused")) return false;
  const { failed } = await switchAll(desk, action);
  if (failed.length > 0) throw failed[0]!.why;
  return true;
}

/** For the service loop: signal every change, whoever made it, and set the links up once. */
export function watchBar(desk: Desk, home = homedir()): () => void {
  let before = "", tried = false;
  return () => {
    try {
      if (!existsSync(barDir(home))) return;
      if (!tried) { tried = true; installLinks(desk, home); }
      const next = JSON.stringify([bar(desk, linksWork(home)), held(desk).map((x) => [x.desk.ref, x.chat, x.owner])]);
      if (next !== before) { before = next; touchBar(home); }
    } catch { /* the service matters, not its status bar */ }
  };
}

const quote = (s: string) => "'" + s.replaceAll("'", "'\\''") + "'";

/** What the app runs. macOS starts it without the user's PATH, so the service's own is written in. */
export function linkScript(command: string[], env: NodeJS.ProcessEnv): string {
  const vars = ["PATH", "SHIKIGAMI_HOME", "OCS_HOME"].filter((k) => env[k]).map((k) => k + "=" + quote(env[k]!));
  const line = ["/usr/bin/env", ...vars, ...command.map(quote), "lark", "oncall", "link", ""].join(" ");
  return "on open location u\n\ttry\n\t\tdo shell script " + '"' + line.replaceAll("\\", "\\\\").replaceAll('"', '\\"') + '"' + " & quoted form of u\n\tend try\nend open location\n";
}

type Register = (flag: "-f" | "-u", app: string) => unknown;
const register: Register = (flag, app) => spawnSync("/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister", [flag, app], { stdio: "ignore", timeout: 15_000 });

function remove(app: string, tell: Register): void {
  if (!ours(app)) return;
  tell("-u", app);
  rmSync(app, { recursive: true, force: true });
}

/** macOS opens a custom link only through an app: a small one that passes it to this program. */
export function installLinks(desk: Desk, home = homedir(), env: NodeJS.ProcessEnv = process.env, tell: Register = register): void {
  if (process.platform !== "darwin" || !existsSync(servicePlist(home))) return;
  const app = appPath(home), script = linkScript(selfCommand(), env);
  if (existsSync(app) && !ours(app)) return;
  if (!existsSync(app) || desk.get("link-script") !== script) {
    mkdirSync(join(home, "Applications"), { recursive: true });
    // Built beside its final place, so a failure leaves nothing half-made there.
    const dir = mkdtempSync(join(home, "Applications", ".shikigami-")), made = join(dir, linkApp), plist = join(made, "Contents", "Info.plist");
    try {
      const run = (cmd: string, ...args: string[]) => execFileSync(cmd, args, { stdio: "ignore", timeout: 30_000 });
      writeFileSync(join(dir, "links.applescript"), script);
      run("/usr/bin/osacompile", "-o", made, join(dir, "links.applescript"));
      run("/usr/bin/plutil", "-replace", "CFBundleIdentifier", "-string", appId, plist);
      run("/usr/bin/plutil", "-replace", "LSUIElement", "-bool", "true", plist);
      run("/usr/bin/plutil", "-replace", "CFBundleURLTypes", "-json", '[{"CFBundleURLName":"Shikigami","CFBundleURLSchemes":["shikigami"]}]', plist);
      run("/usr/bin/codesign", "--force", "--deep", "-s", "-", made);
      // Read again: building took a while. A rename does not replace an app that is there.
      if (ours(app)) rmSync(app, { recursive: true, force: true });
      renameSync(made, app);
      tell("-f", app);
      desk.set("link-script", script);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  // Only now, so that links work all the while.
  remove(oldPath(home), tell);
}

export function removeLinks(home = homedir(), tell: Register = register): void {
  if (process.platform !== "darwin") return;
  for (const app of [appPath(home), oldPath(home)]) remove(app, tell);
}
