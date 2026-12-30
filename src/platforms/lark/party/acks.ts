// "Got it" and "I'll check": the user sees them in Lark, and a session has nothing to do about them (`party acks <chat> skip`).
// Only messages that say nothing else. "OK" or "行" alone may be the answer to a question, so it is never one.
const HAN = /\p{Script=Han}/u;
const ACK = new RegExp("^(?:" + [
  "(?:我(?:这边)?)?(?:已)?收到", "(?:我)?(?:了解|明白|知道了)", "谢谢(?:你|大家)?|多谢|感谢|辛苦(?:了|啦)?",
  "我(?:们|这边)?(?:先|再|来|去|马上|现在|这就)*(?:查|看|排查|核对|检查)(?:一?下|一?看|一?查)(?:日志|代码)?",
  "承知(?:しました|です)|了解(?:しました|です)|確認します",
].join("|") + ")(?:哈|啊|哦|了|啦|~|～)*$", "u");
const ACK_LATIN = /^(?:got it|noted|roger(?: that)?|received|understood|thanks?(?: you| a lot| so much)?|thx|(?:i['’]ll|i will|let me|will) (?:check|look|take a look|have a look|look into it)(?: it)?|recibido|entendido|gracias|lo (?:reviso|miro))$/i;
const FILLER = /^(?:好|好的|好滴|嗯+|哈+|ok(?:ay)?|はい|vale)$/i;

/** What the parts of a message are: "got it", a word like "ok", or anything more. */
function partsOf(text: string): string[] {
  const parts = text.replace(/<at\b[^>]*>[^<]*<\/at>/g, " ").replace(/@[^\s,，:：]+/g, " ").replace(/\[[^\[\]\s]{1,20}\]/g, " ").replace(/[\p{Extended_Pictographic}\u{FE0F}\u{1F3FB}-\u{1F3FF}]/gu, " ")
    .split(/[\n，,。.！!、；;]+/).flatMap((x) => (HAN.test(x) ? x.split(/\s+/) : [x.trim().replace(/\s+/g, " ")])).filter((x) => x !== "");
  return parts.map((x) => (ACK.test(x) || ACK_LATIN.test(x) ? "ack" : FILLER.test(x) ? "filler" : "more"));
}
export function isAck(text: string): boolean { const said = partsOf(text); return said.includes("ack") && !said.includes("more"); }
/** Also "ok" alone and a mere emoji: for where no question was asked. */
export const saysNothing = (text: string): boolean => !partsOf(text).includes("more");
