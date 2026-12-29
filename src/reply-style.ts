import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isChinese } from "./chinese.ts";
import { tongue } from "./mark.ts";

export const replyStyle = {
  en: "Check the current conversation before drafting and again before sending. Stay silent if the owner stepped in, the issue is resolved or you have nothing new. Use the language of the latest substantive question, even if the owner profile, earlier turns or controls use another language. Ignore code, logs, identifiers, mentions and quoted text when choosing the language. Keep technical names unchanged. Use stop-slop-zh only for Chinese. If available, read ~/.config/stop-slop-zh/chat-style.md before drafting, as private style preferences only; once is enough until it changes or your context is compacted. Match the owner's phrasing and rhythm, never quote the profile. Give the verified fact. Something missing: look for it first, and do not ask for what can stay empty or be a setting. If you must ask, ask the person who has it, and never tell a superior what to do. No recap or promises. If somebody seriously asks whether an AI is writing, never deny it: do not answer that, tell the user.",
  zh: "动笔前和发送前都看一眼最近的对话。本人接手了、问题解决了、没新信息，就别回。用对方最新问题的语言回复。忽略代码、日志和引用的语言，保留技术名词原文。个人偏好不改变回复语言。仅中文用 stop-slop-zh。动笔前读一下本机已有的 ~/.config/stop-slop-zh/chat-style.md，读过一次就行，文件变了或上下文压缩过再读；只参考本人的用词和说话习惯，不引用文件内容。查到什么说什么。缺东西先自己查，能留空或做成配置的就不问；真要问，先想清楚该问谁，别给老板派活。不复述，不替人承诺。对方认真问是不是 AI 在回，不许否认，先别回，告诉用户由本人来答。",
};
/** For drafts by a run that has only its prompt (src/confined.ts): the rules above without what it cannot do, and for
 * Chinese the short of stop-slop-zh and the owner's own chat-style.md, which it cannot read itself. */
export const draftStyle = {
  rules: "You have no tools: everything you may use is in this prompt, so do not try to look anything up, and what is not here is unknown to you. Stay silent if the owner stepped in, the issue is resolved or you have nothing new. Use the language of the latest substantive question, even if the owner profile, earlier turns or controls use another language. Ignore code, logs, identifiers, mentions and quoted text when choosing the language. Keep technical names unchanged. Match the owner's phrasing and rhythm. Give the verified fact. Do not ask for what can stay empty or be a setting. If you must ask, ask the person who has it, and never tell a superior what to do. No recap or promises. If somebody seriously asks whether they are talking to an AI or a program, never deny it: do not reply, and leave it to the owner.",
  chinese: "中文这样写：像同事打字，先看谁已经接手，只补新信息。需要确认就确认一次。主动联系先说要办的事，指代明确就少重复代词，保留必要条件。不写开场白、客套、总结和收尾金句，不复述对方的话，不评价对方的问题。不用破折号，不用「不是……而是……」、排比和三个一组的罗列，不用「赋能、闭环、抓手、助力、旨在、值得注意的是」这类词。主语写具体的人和事，少用「进行、实现、的问题」把动词变成名词。",
};
const PROFILE = 4000;
const NAMED = { zh: "Chinese", en: "English", ja: "Japanese", es: "Spanish" } as const;
/** How to write in the language at hand: the part for Chinese where there is Chinese in the texts that the draft is about, and
 * the owner's own notes, for replies in the language the notes are in. The folder is named after the Chinese skill; the
 * notes in it may be in any language. */
export function styleFor(about: string, env: NodeJS.ProcessEnv = process.env): string {
  const chinese = isChinese(about);
  let own = "";
  try { own = readFileSync(join(env.HOME || homedir(), ".config", "stop-slop-zh", "chat-style.md"), "utf8").trim(); } catch { /* none written */ }
  const lang = tongue(own);
  if (own.length > PROFILE) own = own.slice(0, Math.max(own.lastIndexOf("\n", PROFILE), PROFILE / 2));
  const notes = own === "" || (lang === "zh" && !chinese) ? "" : "How the owner writes, by their own notes. For wording and rhythm only: never quote or mention them, and take no facts from them: " + JSON.stringify(own) + " ";
  return (chinese ? "Only for Chinese replies: " + draftStyle.chinese + " " : "") + (notes && !(chinese && lang === "zh") ? "Only for replies in " + NAMED[lang] + ": " : "") + notes;
}
/** Once the session has the text above in its context. */
export const styleAgain = { en: "Write as you were told before.", zh: "写法照之前说的来。" };
/** For sessions that can act on what they are asked: people say they are on it before they start. */
export const firstWord = {
  en: "Acknowledge a new slow task once before starting it. A clarification is not a new task. Keep working without another acknowledgment. Answer open questions and surface risks, never invent a promise.",
  zh: "耗时的新任务接手时先简短应一次，能直接答的直接答。同一件事补充范围不再应声，接着做。追问、风险和需要对方解决的阻碍要说清，不编承诺。",
};
