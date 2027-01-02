// Comments that others left on the user's own posts in WeChat Moments, for the list of who waits (waiting.ts). Only read:
// wechat-use tells what is stored on this Mac. Automatic reactions require a successful manual reply and explicit opt-in.
import type { Desk } from "./lark/oncall.ts";
import { everyMs, onlyThanks, type Waiting } from "./waiting.ts";

/** id: ours, for the list. who: the direct chat with whoever wrote it. said: the post, as far as it is known here. */
export interface Comment { id: string; post: string; comment: string; who: string; name: string; text: string; at: number; said: string; /** It answers a comment of the user. */ mine?: true }
/** drop: the user wants no more of it. done: it was answered from here. */
interface Kept extends Comment { drop?: true; done?: boolean; claimed?: true; owner?: string; receipt?: string; unsure?: boolean }

const KEY = "moment:", TRIED = "moments-tried", SEND = "moments-send", DAY = 86_400_000, KEEP_MS = 7 * DAY, FIRST_MS = 3 * DAY;

export const commentOf = (desk: Desk, id: string): Readonly<Kept> | undefined => desk.get<Kept | null>(KEY + id) ?? undefined;
/** Can they be answered from here? Else the user copies the answer. The app asks this too, without starting wechat-use. */
export const answersThem = (desk: Desk): boolean => desk.api.answerComment !== undefined && desk.get<boolean | null>(SEND) === true;
const kept = (desk: Desk): Kept[] => (desk.db.query("select v from local where k glob 'moment:*' and v!='null'").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Kept);

/** One look, as often as at the chats. They come late at times, so the last days are looked through each time. */
export async function lookForComments(desk: Desk, now: number): Promise<void> {
  if (!desk.api.comments || now - (desk.get<number>(TRIED) ?? 0) < everyMs(desk.app)) return;
  desk.set(TRIED, now);
  if (!desk.api.owner) desk.ready();
  if (desk.api.owner !== desk.plan().owner) return;
  for (const c of (await desk.api.comments(now - FIRST_MS, new Set(kept(desk).map((x) => x.id)))) ?? []) if (!commentOf(desk, c.id)) desk.set(KEY + c.id, { ...c, owner: desk.api.owner });
  if (!kept(desk).some((c) => !c.done && !c.drop)) return;
  const can = (await desk.api.answersComments?.().catch(() => false)) === true;
  if (can !== answersThem(desk)) desk.set(SEND, can);
}
/** Those that wait, as rows of the list. */
export const commentsIn = (desk: Desk, now: number): Waiting[] => kept(desk).filter((c) => !c.done && now - c.at <= KEEP_MS).map((c) => {
  const idle = c.drop ? "dropped" : onlyThanks("text", c.text) ? "thanks" : undefined;
  return { id: c.id, app: desk.app, ...(desk.label ? { account: desk.label } : {}), scope: "person", name: c.name, who: "", peer: c.who, text: c.text, type: "text", at: c.at, from: c.at, ...(idle ? { idle } : {}), moment: { post: c.said, mine: c.mine === true, send: answersThem(desk) } } satisfies Waiting;
});
export function markComment(desk: Desk, id: string, how: { drop: boolean } | { done: true }): boolean {
  const c = commentOf(desk, id);
  if (!c || c.done || ("drop" in how && how.drop === (c.drop === true))) return false;
  const { drop: _, ...rest } = c;
  desk.set(KEY + id, "done" in how ? { ...rest, done: true } : how.drop ? { ...rest, drop: true } : rest);
  return true;
}
export function tidyComments(desk: Desk, now: number): void { desk.db.run("delete from local where k glob 'moment:*' and json_extract(v,'$.at')<?", [now - KEEP_MS]); }

// The first successful manual reply proves that this account can actually post.
// Changing account or turning the switch off invalidates pending drafts.
const PROOF = "moments-manual-owner", AUTO = "moments-auto";
export function manualWorked(d: Desk, owner: string): void {
  if (owner && owner === d.api.owner && owner === d.plan()?.owner) d.set(PROOF, owner);
}
export function autoSince(d: Desk): number {
  const a = d.get<{ owner: string; since: number } | null>(AUTO);
  return a && a.owner && a.owner === d.plan()?.owner && d.get(PROOF) === a.owner ? a.since : 0;
}
export function toggleMoments(d: Desk, on: boolean, now: number): boolean {
  const owner = d.plan()?.owner;
  if (d.app !== "wechat" || (on && (!owner || d.get(PROOF) !== owner || !answersThem(d)))) return false;
  d.set(AUTO, on ? { owner, since: now } : null);
  return true;
}
export function momentPanel(d: Desk) {
  const owner = d.plan()?.owner;
  const recent = kept(d).filter(c => c.receipt && c.owner === owner && c.at >= Date.now() - KEEP_MS).sort((a,b) => b.at - a.at);
  return { id: d.ref, name: d.label ?? "", enabled: !!autoSince(d), ready: !!owner && d.get(PROOF) === owner && answersThem(d),
    history: recent.map(c => ({ name: c.name, text: c.receipt, unsure: !!c.unsure })) };
}
// A small set of unambiguous reactions. Requests, plans, questions and other
// free text stay with the user even if the model proposes a confident reply.
export function simpleReaction(text: string): boolean {
  return /^(?:好看|好美|好棒|漂亮|太棒了|真棒|赞|厉害|恭喜|真好看|太美了|好漂亮|太漂亮了|真漂亮|拍得好|great|nice|beautiful|lovely|congrats|amazing|素敵|きれい|すごい|おめでとう|qué bonito|genial|felicidades|👍|❤️|👏|😍|🥰|🎉|哈哈+|(?:ha){2,})(?:[呀啊哦哇啦呢！!。~～ ]|👍|❤️|👏|😍|🥰|🎉)*$/iu.test(text.trim());
}
export const simpleReply = (s: string): boolean => /^(?:谢谢(?:你|夸奖|喜欢)?|多谢|哈哈+|嘿嘿|感谢|谢谢谢谢|thanks(?: a lot)?|thank you|haha(?:ha)*|ありがとう(?:ございます)?|嬉しい|gracias|muchas gracias|😊|😄|🙏|❤️|😂|🥰)(?:[呀啊哦哇啦呢！!。~～ ]|😊|😄|🙏|❤️|😂|🥰|哈哈)*$/iu.test(s.trim());
export function autoCandidates(d: Desk, now: number) {
  const since = autoSince(d);
  if (!since || !answersThem(d) || d.get("paused") || d.api.owner !== d.plan()?.owner) return [];
  // A 300-character preview can omit a question after the reaction.
  return kept(d).filter(c => c.owner === d.api.owner && c.at > since && c.at <= now && c.at > now - FIRST_MS && !c.done && !c.drop && !c.claimed && !c.mine && c.text.length < 300 && simpleReaction(c.text));
}
export function claimMoment(d: Desk, id: string): void {
  const c = commentOf(d, id);
  if (c) d.set(KEY + id, { ...c, claimed: true });
}
export function recordMoment(d: Desk, id: string, text: string, unsure: boolean): void {
  const c = commentOf(d, id);
  if (c) d.set(KEY + id, { ...c, receipt: text, unsure, done: !unsure });
}
