// `shikigami open <name of a covered chat>`: goes to the session of the chat, or opens one. In the app it is the button in the row of the
// chat, which on Windows only a signed app may press.
import { goesOn, sessionFor, sessionInTerminal } from "./lark/oncall-session.ts";
import { jump } from "./lark/oncall-jump.ts";
import { Desk } from "./lark/oncall.ts";
import { ownTerminal } from "./lark/own-terminal.ts";
import { routes } from "./lark/oncall-view.ts";
import { withApps } from "./oncall-apps.ts";
import type { ChatSession } from "../sessions/address.ts";
import { type Sessions, systemDeps, Trouble, type Where } from "../sessions/index.ts";

/** Undefined when it is not for this: no chat of this name is covered, or several are, or a session asks and not the user. */
export async function openChat(name: string, s: Sessions, main?: Desk, person = ownTerminal(), sys = systemDeps()): Promise<Where | undefined> {
  if (!person) return undefined;
  const desk = main ?? withApps(new Desk());
  if (!desk.isSetUp()) return undefined;
  const found = [desk, ...desk.others].flatMap((d) => Object.values(d.plan()?.targets ?? {}).filter((t) => t.name === name && !routes(d.wake()).some((r) => r.chat === t.chat)).map((t) => ({ d, chat: t.chat })));
  if (found.length !== 1) return undefined;
  const { d, chat } = found[0]!, kept = d.get<ChatSession | null>("session:" + chat);
  if (kept?.id && goesOn(kept, sys.env)) try { return await s.open(kept.id); } catch (e) { if (!(e instanceof Trouble && e.code === "gone")) throw e; }
  if (sys.has("rex")) { if ((await jump({ kind: "session", chat, name }, (c, n) => sessionFor(d, c, n, sys.run), sys.run)) === "gone") throw new Trouble("failed"); }
  else if (!(await sessionInTerminal(d, chat, name, (...a) => s.start(...a)))) throw new Trouble("failed");
  return { how: "started" };
}
