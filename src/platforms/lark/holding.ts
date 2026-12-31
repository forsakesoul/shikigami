// "Let me check and get back to you": says that somebody is on it and decides nothing. On-call sends no such line for the user, and from somebody who was asked to decide it is not an answer yet (oncall-deputy.ts).
// Only a text that says nothing else. "OK, but use the old one" and "fine, I'll check the logs" are for the reader to judge.
const LATER = new RegExp("^(?:" + [
  "(?:那|让|等)?(?:我(?:们|这边)?)?(?:先|再|得|要|去|来|马上|现在|稍后|晚点|回头|这就)*(?:确认|核实|核对|看|查|问|想|考虑|了解|研究)(?:一?下|一?看|一?查|一?问|一?想)(?:情况)?(?:再|后|之后)?(?:回复?[你您]|告诉[你您]|跟[你您]说|答复[你您]|给[你您](?:答复|回复|回话|消息))?",
  "(?:我)?(?:晚点儿?|晚些(?:时候)?|稍后|待会儿?|等?(?:一)?会儿?|回头|确认(?:完|好|后)|看(?:完|了))(?:我)?(?:再)?(?:回复?[你您]?|告诉[你您]|跟[你您]说|答复[你您]?|给[你您](?:答复|回复|回话|消息)|看|说)",
  "(?:请)?(?:稍等|等一?下|等等|等会儿?|等我(?:一?下|确认一?下|看一?下)?)", "(?:我)?(?:现在)?(?:在忙|在开会|有点忙)",
  "(?:少々|ちょっと|少し)?(?:お)?待ち?(?:って)?(?:ください|くださいね|ね)?", "確認(?:します|してみます|して(?:から)?(?:また)?(?:ご)?(?:連絡|返信|返事)します|しますね)", "(?:後で|後ほど|のちほど|あとで|また)(?:ご)?(?:連絡|返信|返事|確認)します",
].join("|") + ")(?:哈|啊|哦|呢|吧|了|啦|~|～)*$", "u");
const EN = "(?:i['’]?ll|i will|let me|will|i need to|i have to|gonna|going to)";
const LATER_LATIN = new RegExp("^(?:" + [
  EN + " (?:just |quickly )?(?:check|look|take a look|have a look|look into (?:it|this|that)|think about (?:it|this|that)|confirm|ask around)(?: (?:it|this|that|on (?:it|this|that)|with (?:the team|them)))?(?: first)?(?:(?: and| then|,)* (?:(?:i['’]?ll|will) )?(?:get back to you|let you know|come back to you|tell you)(?: (?:later|soon|shortly|today|tomorrow|in a bit))?)?",
  "(?:i['’]?ll |i will |will )?(?:get back to you|let you know|come back to you)(?: (?:on (?:it|this|that)|later|soon|shortly|today|tomorrow|in a bit))*",
  "(?:one|just a|a) (?:sec|second|moment|minute)(?: please)?|(?:i['’]?m |just )?(?:checking|looking into (?:it|this|that))(?: now)?|hold on|hang on|in a meeting|busy right now",
  "(?:lo |déjame |dejame |voy a )+(?:reviso|miro|consulto|confirmo|compruebo|revisar(?:lo)?|mirar(?:lo)?|consultar(?:lo)?|confirmar(?:lo)?|comprobar(?:lo)?)(?: y (?:te|le) (?:digo|aviso|cuento|respondo|contesto)(?: (?:luego|después|más tarde|algo))?)?",
  "(?:luego |después |ahora )?te (?:digo|aviso|cuento|respondo|contesto)(?: (?:luego|después|más tarde|algo))?|un momento|dame un (?:momento|minuto)",
].join("|") + ")$", "iu");
/** Heard, and neither yes nor no. */
const HEARD = /^(?:(?:我)?收到(?:了|啦)?|知道了|got it|noted|received|recibid[oa])$/iu;
/** In front of "I'll check" this is only polite. Alone, or before "got it", it may be the answer. */
const NOD = /^(?:好|好的|好滴|嗯+|哦+|哈+|行|ok(?:ay)?|sure|thanks?(?: you)?|thx|sorry|hi|hey|hello|谢谢|多谢|不好意思|抱歉|はい|了解(?:です|しました)?|すみません|vale|gracias|perdona|hola)$/iu;

/** Only "I'll check", with nothing in it for them. "Got it" alone may be all that a piece of news needs. */
export const stalls = (text: string): boolean => { const k = kindsOf(text); return !k.includes("more") && k.includes("later"); };
export function holds(text: string): boolean {
  const kinds = kindsOf(text);
  return !kinds.includes("more") && (kinds.includes("later") || (kinds.includes("heard") && !kinds.includes("nod")));
}
export function kindsOf(text: string): ("later" | "heard" | "nod" | "more")[] {
  const parts = text.replace(/して、/g, "して").replace(/<at\b[^>]*>[^<]*<\/at>/g, " ").replace(/@[^\s,，:：]+/g, " ").replace(/\[[^\[\]\s]{1,20}\]/g, " ").replace(/[\p{Extended_Pictographic}\u{FE0F}\u{1F3FB}-\u{1F3FF}]/gu, " ")
    .split(/[\n，,。.！!、；;…]+/).flatMap((x) => (/\p{Script=Han}/u.test(x) ? x.split(/\s+/) : [x.trim().replace(/\s+/g, " ")])).filter((x) => x !== "");
  return parts.map((x) => (LATER.test(x) || LATER_LATIN.test(x) ? "later" : HEARD.test(x) ? "heard" : NOD.test(x) ? "nod" : "more"));
}
