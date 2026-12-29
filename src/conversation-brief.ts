// The model gets a short suggestion, never the detector's input. A missing or
// older detector must not stop a wake or silently decline a job for the owner.
import { execFile } from "node:child_process";
import type { Message } from "./platforms/types.ts";
import { stopSlop } from "./chat-check.ts";
import { isChinese } from "./chinese.ts";
import { unmark } from "./mark.ts";

type Input = {
  chat: string; me: string | string[] | undefined; group: boolean;
  /** Oldest first. A partial page may not contain the current message. */
  history: readonly Message[]; current?: Message; proactive?: boolean;
};
function clean(s: string): string {
  return unmark(s).replace(/https?:\/\/\S+|[a-zA-Z0-9_.+/=-]{20,}|\b\d{6,}\b/gu, "…")
    .replace(/(?:密码|密钥|验证码|password|secret|token)\s*[:=：]\s*\S+/giu, "…").slice(0, 480);
}
export function briefInput({chat,me,group,history,current,proactive = false}: Input) {
  const mine = new Set(Array.isArray(me) ? me : me ? [me] : []);
  const inScope = (m: Message) => (!m.chat_id || m.chat_id === chat) &&
    (!current || (m.thread_id ?? null) === (current.thread_id ?? null));
  if (current && (!inScope(current) || current.deleted || !current.content?.trim() || (current.msg_type && !["text","post"].includes(current.msg_type)))) return;
  const at = current ? history.findIndex(m => m === current || (current.message_id && m.message_id === current.message_id)) : history.length;
  const prior = at < 0 ? [] : history.slice(0, at);
  const rows = current ? [...prior.slice(-31), current] : prior.slice(-32);
  const messages = rows.filter(m => inScope(m) && !m.deleted && m.content?.trim() &&
    (!m.msg_type || m.msg_type === "text" || m.msg_type === "post"))
    .map(m => ({role: m.sender?.id && mine.has(m.sender.id) ? "owner" : "peer", text: clean(m.content!)}));
  if (!messages.length || !isChinese(messages.at(-1)!.text, { near: messages.slice(0, -1).reverse().map(m => m.text) })) return;
  return {messages, group, proactive};
}

export async function conversationBrief(input: Input, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const bin = stopSlop(env);
  if (!bin) return "";
  try {
    const data = briefInput(input);
    if (!data) return "";
    return await new Promise<string>(resolve => {
      const child = execFile(bin, ["brief", "--conversation", "-"], {
        env: {PATH: env.PATH ?? process.env.PATH}, timeout: 800, killSignal: "SIGKILL", maxBuffer: 2048, encoding: "utf8",
      }, (err, stdout) => {
        const hint = stdout?.trim() ?? "";
        resolve(!err && hint && Buffer.byteLength(hint) <= 300 && !/[\r\n]/.test(hint) ? "写前提示（不授权操作）：" + hint : "");
      });
      child.stdin?.on("error", () => resolve(""));
      child.stdin?.end(JSON.stringify(data));
    });
  } catch { return ""; }
}

// A short acknowledgment often starts work within this very turn. There will
// be no incoming wake before the result. Keep the reminder out of chat/stdout.
export async function afterAcknowledgment(text: string, env: NodeJS.ProcessEnv): Promise<void> {
  const body = text.replace(/^(?:@\S+\s+)*/u,"").trim();
  if (body.length > 48 || /[？?吗么]/u.test(body)) return;
  const prefix = /^(?:(?:行|好的?|嗯+|收到)[，,\s]*)?我(?:先|来|去|再|这边|现在)*(?:看|查|核对|确认|排查|处理)(?:一下|下|看|查)/u.exec(body);
  if (!prefix) return;
  const note = await conversationBrief({chat:"",me:"owner",group:false,proactive:true,
    history:[{content:prefix[0],sender:{id:"owner"}}]},env);
  if (note) console.error(note);
}
