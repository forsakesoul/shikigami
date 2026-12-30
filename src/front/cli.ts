// `shikigami front …`: the app's page of the front desk, without the app. Sending asks the user in their own terminal: an
// agent that runs commands must not be able to answer strangers on its own.
import type { Locale } from "../i18n.ts";
import { hidden } from "../platforms/hidden.ts";
import { channelOf, frontView, setRepo } from "../platforms/oncall-front.ts";
import { adoptBot, dropBot, whyNot } from "../platforms/telegram/bot-connect.ts";
import { TOKEN } from "../platforms/telegram/bot.ts";
import { FrontDesk } from "./desk.ts";
import { hub, publish, type Hub } from "./cases.ts";
import { Library } from "./library.ts";
import { frontTexts } from "./words.ts";
import { resolve } from "node:path";

export const FRONT_SPEC = { value: [], bool: [] } as const;
export interface Terminal { own: boolean; secret(ask: string): Promise<string>; sure(ask: string): boolean }
const terminal: Terminal = { own: process.stdin.isTTY === true && process.stderr.isTTY === true, secret: hidden, sure: (ask) => /^y(es)?$/i.test((prompt(ask) ?? "").trim()) };

export async function cmdFront(parsed: { positional: string[]; flags: Map<string, string | true> }, lang: Locale, d = new FrontDesk(), at = terminal, fetchImpl: typeof fetch = fetch, h: Hub = hub(d.env)): Promise<void> {
  const [op = "status", ...rest] = parsed.positional, w = frontTexts[lang], line = rest.join(" ").trim(), say = (x: unknown) => console.log(JSON.stringify(x, null, 2));
  const status = () => { const { items, caps: _caps, cases, ...x } = frontView(d); say({ beta: true, ...x, waiting: items.filter((i) => i.state === "open" || i.state === "unsure").length, problems: cases.filter((c) => c.state === "draft").length, ...(x.connected ? {} : { next: w.none }), ...(x.missed ? { missed: w.missed } : {}) }); };
  const mine = () => { if (!at.own) throw Error(w.own); };
  if (parsed.flags.size > 0) throw Error(w.usage);
  if (op === "status" && line === "") return status();
  if (op === "connect" && line === "") {
    mine();
    console.error(w.agree + "\n\n" + w.father + "\nhttps://t.me/BotFather");
    const token = (await at.secret(w.token + ": ")).trim();
    if (!new RegExp("^" + TOKEN + "$").test(token)) throw Error(w.bad);
    const got = await adoptBot(d, token, fetchImpl);
    if (typeof got === "string") throw Error(whyNot(lang, got));
    console.error(w.group(got.username) + "\nhttps://t.me/" + got.username + "?startgroup=desk\nshikigami front on <…>");
    return;
  }
  const channel = channelOf(d.env, fetchImpl);
  if (!channel) throw Error(["on", "off", "waiting", "send", "again", "done", "back", "limit", "level", "file", "unfile", "repo", "problems", "report", "drop", "issues", "fixer", "pause", "resume", "disconnect"].includes(op) ? w.none : w.usage);
  const listed = () => frontView(d).items;
  const one = () => { const i = /^[1-9]\d{0,2}$/.test(rest[0] ?? "") ? listed()[Number(rest[0]) - 1] : undefined; if (!i) throw Error(w.noNumber); return i; };
  const problems = () => frontView(d).cases, problem = () => { const c = /^[1-9]\d{0,2}$/.test(rest[0] ?? "") ? problems()[Number(rest[0]) - 1] : undefined; if (!c) throw Error(w.noNumber); return c; };
  const did = (ok: boolean) => { if (!ok) throw Error(w.noNumber); status(); };
  switch (op) {
    case "on": case "off": {
      const all = d.state().groups.filter((g) => !g.gone), same = all.filter((g) => g.name === line || g.id === line), found = same.length > 0 ? same : all.filter((g) => g.name.toLowerCase().includes(line.toLowerCase()));
      if (line === "" || found.length === 0) throw Error(w.noGroup(line));
      if (found.length > 1) throw Error(w.several(found.map((g) => g.name).slice(0, 8).join(", ")));
      d.cover(found[0]!.id, op === "on");
      return status();
    }
    case "waiting": if (line === "") return say(listed().map((i, n) => ({ n: n + 1, group: i.group, from: i.from, at: i.at, state: i.state, messages: i.lines.map((l) => (l.kind ? "[" + l.kind + "] " : "") + l.text), draft: i.draft || null, ...(i.why ? { why: i.why } : {}), ...(i.said ? { said: i.said } : {}) }))); break;
    case "send": {
      mine();
      const i = one(), text = rest.slice(1).join(" ").trim() || i.draft;
      if (text === "") throw Error(w.usage);
      console.error(i.group + " · " + i.from + "\n" + i.lines.map((l) => "> " + (l.kind ? "[" + l.kind + "] " : "") + l.text).join("\n") + "\n\n" + (text === i.draft ? i.marked : text) + "\n");
      if (!at.sure(w.sure)) throw Error(w.notSent);
      const failed = await d.send(channel, i.id, text);
      if (failed) throw Error(d.state().items.find((x) => x.id === i.id)?.state === "unsure" ? w.unsure : w.notSent);
      return status();
    }
    case "again": if (rest.length === 1) return did(d.again(one().id)); break;
    case "done": if (rest.length === 1) return did(d.done(one().id)); break;
    case "back": if (rest.length === 1) return did((await d.takeBack(channel, one().id)) === undefined); break;
    case "limit": if (rest.length === 1 && d.cap(Number(line))) return status(); break;
    // What strangers may hear, and what goes out without a click, is for the user alone.
    case "level": mine(); if (d.level(line)) return status(); break;
    case "file": case "unfile": mine(); if (line === "") break; if (!d.file(resolve(line), op === "file")) throw Error(w.noFile); return status();
    case "repo": mine(); if (line === "") break; if (!(await setRepo(d, line === "off" ? "" : line, new Library(fetchImpl)))) throw Error(w.noRepo); return status();
    case "problems": if (line === "") return say(problems().map((c, i) => ({ n: i + 1, state: c.state, title: c.title, text: c.text, ...(c.same ? { same: "#" + c.number + " " + c.same } : {}), ...(c.looked ? {} : { looked: false }), ...(c.url ? { url: c.url } : { web: c.web }), ...(c.tag ? { fixed: c.tag } : {}) }))); break;
    case "report": {
      mine();
      const c = problem();
      console.error((c.same ? "#" + c.number + " " + c.same : c.title) + "\n\n" + c.text + "\n");
      if (!at.sure(w.public)) throw Error(w.notSent);
      const failed = await publish(d, h, c.id, c.title + "\n" + c.text);
      if (failed) throw Error(d.state().cases.find((x) => x.id === c.id)?.state === "unsure" ? w.unsureIssue : w.noHub + "\n" + c.web);
      return status();
    }
    case "drop": if (rest.length === 1) return did(d.drop(problem().id)); break;
    case "issues": mine(); if (line === "ask" || line === "direct") { d.direct(line === "direct"); return status(); } break;
    case "fixer": mine(); if (line !== "" && d.fixer(line === "off" ? "" : line)) return status(); break;
    case "pause": case "resume": if (line === "") { d.pause(op === "pause"); return status(); } break;
    case "disconnect": if (line === "") { dropBot(d); console.log(w.gone); return; } break;
  }
  throw Error(w.usage);
}
