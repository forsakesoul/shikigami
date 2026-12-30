// "@Kim" typed into the text of a group message is only text: Kim is not notified, and everybody can see that it is not a real mention.
import type { ChatApp, Locale } from "../i18n.ts";

// Not in an address, a path or a package (kim@example.com, @types/node), and not <@U123>, which is how Slack and DingTalk write a real one.
const TYPED = /(?<![A-Za-z0-9._%+\-/<@＠])[@＠](?![a-zA-Z0-9._-]+\/)([\p{L}\p{N}_][^\s@＠<>，。！？、；：（）()'"“”「」,:;!?/]*)(?!\/)(?=[^\p{L}\p{N}]|$)/gu;
/** The first name with a typed @ that mentions nobody. In Telegram @username is a real mention. */
export function plainAt(app: ChatApp, text: string): string | undefined {
  for (const [token, name] of text.matchAll(TYPED)) if (app !== "telegram" || token.startsWith("＠") || !/^[A-Za-z]\w{4,31}(?!\w)/.test(name!)) return "@" + name;
  return undefined;
}

export const plainAtWhy: Record<Locale, (at: string) => string> = {
  zh: (at) => "没发出去：正文里的「" + at + "」只是普通文字，不是真的 @，对方收不到提醒，群里的人也看得出是假的。去掉 @，直接写名字再发。",
  en: (at) => "Not sent: “" + at + "” is only text here, not a real mention. They are not notified, and the group can see that it is not real. Write the name without the @ and send it again.",
  ja: (at) => "送信していません。本文の「" + at + "」はただの文字で、本当のメンションではありません。相手に通知は届かず、グループの人にも本物でないと分かります。@ を外して名前だけを書き、もう一度送ってください。",
  es: (at) => "No enviado: «" + at + "» aquí es solo texto, no una mención real. No recibe ningún aviso y el grupo ve que no es real. Escribe el nombre sin @ y envíalo de nuevo.",
};
/** For `send`, where the user may want exactly this text. */
export const plainAtNow: Record<Locale, string> = {
  zh: "用户在这个会话里让你原样发这一条，就在同一条命令的 -- 前面加 --now。",
  en: " If the user told you in this session to send exactly this, run the same command with --now before the --.",
  ja: "このセッションでユーザーがこの文面のまま送るよう言った場合は、同じコマンドの -- の前に --now を付けてください。",
  es: " Si en esta sesión el usuario te dijo que envíes justo esto, repite el comando con --now antes de --.",
};
