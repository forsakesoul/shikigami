export { checkProfile, needsCheck, slopHits } from "../../../chat-check.ts";
import { unmark } from "../mark.ts";
import { parseLarkJson, type LarkMessage, type LarkRun } from "../chat.ts";

/** The latest texts in the group: ours (oldest first, at most ten) and those of the other people (newest first). */
export async function recentTexts(run: LarkRun, chat: string, me: string, parent?: string): Promise<{ question?: string; own: LarkMessage[]; others: string[]; mine: number; total: number }> {
  const listed = parseLarkJson(await run(["im", "+chat-messages-list", "--chat-id", chat, "--as", "user",
    "--order", "desc", "--page-size", "50", "--no-reactions", "--format", "json"]));
  if (!listed.ok || !Array.isArray(listed.data.messages)) throw new Error("Cannot check recent messages");
  const texts = (listed.data.messages as LarkMessage[]).filter(m =>
    (!m.chat_id || m.chat_id === chat) && m.sender?.id && (!m.sender.sender_type || m.sender.sender_type === "user") && !m.deleted &&
    (!m.msg_type || m.msg_type === "text" || m.msg_type === "post") &&
    typeof m.content === "string" && m.content.trim()
  ).map((m) => ({ ...m, content: unmark(m.content!) }));
  const last = texts.slice(0, 20);
  const question = parent && texts.find(m => m.chat_id === chat && m.message_id === parent && m.sender!.id !== me)?.content;
  return { ...(question ? {question} : {}), own: texts.filter((m) => m.sender!.id === me).slice(0, 10).reverse(), others: texts.filter((m) => m.sender!.id !== me).slice(0, 20).map((m) => m.content),
    mine: last.filter((m) => m.sender!.id === me).length, total: last.length };
}

const ON_IT = /看下|看看|看一下|查下|查查|查一下|我看|我查|我去|问下|问问|稍等|收到|look|check|on it|one sec|moment/i;
const bare = (text: string) => text.replace(/@\S+/g, "").replace(/[\s\p{P}]/gu, "").toLowerCase();
/** A short "on it" in the very words of one of our last five messages: people do not do that. */
export function sameWords(body: string, own: readonly string[]): boolean {
  const said = bare(body);
  return said.length > 1 && [...said].length <= 16 && ON_IT.test(body) && own.slice(-5).some((x) => bare(x) === said);
}
