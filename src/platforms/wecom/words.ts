// What the service and the command say about WeCom.
import type { Locale } from "../../i18n.ts";
import type { Trouble } from "./source.ts";

export interface WecomTexts {
  usage: string; from(name: string): string; other: string; stopped: string;
  trouble: Record<Trouble, string>;
  /** Nothing was passed on yet, and what to switch on. */
  none: string; steps: readonly string[]; /** Both are on, and still nothing. */ still: string; reminder: string;
  note: string; noGroup(name: string): string; several(names: string): string; noNumber: string;
}
const COMMANDS = "status | on | off | check | groups | cover group <name> | take back <name> | waiting | done <n>";
const texts: Record<Locale, WecomTexts> = {
  zh: {
    usage: "用法：shikigami wecom " + COMMANDS.replace(/<name>/g, "<群名>").replace("<n>", "<编号>") + "\n企业微信（试用）：读企业微信转到微信的消息，拟好回复，由你自己发。",
    from: (n) => "企业微信：" + n, other: "发来的不是文字", stopped: "企业微信的消息读不到了",
    trouble: { no_cli: "没有装 wechat-use", old: "你装的 wechat-use 还读不了企业微信的消息，要等它的下一版", closed: "式神用的那个微信没有打开，或者没有登录", busy: "微信正忙，过一会儿再读", shape: "wechat-use 给的内容看不懂，先升级它和式神", failed: "wechat-use 出错了，运行 wechat-use doctor 看看" },
    none: "还没收到企业微信转来的消息。先让式神用的那个微信关注你们企业的微信插件，再打开这两个开关：",
    steps: ["你自己：在企业微信的消息通知设置里，关掉「仅在企业微信中接收消息」", "企业管理员：在管理后台的微信插件设置里，允许成员在微信里收聊天消息"],
    still: "两个都打开了还是没有，可能是式神还认不出这些消息：这部分没有用真实账号试过。请到 https://github.com/leeguooooo/shikigami/issues/221 告诉我们，不要贴聊天内容。",
    reminder: "企业微信只转来了提醒，没有正文。要请管理员在微信插件设置里，允许成员在微信里收聊天消息。",
    note: "式神不会替你发，也不操作企业微信，因为企业微信会处罚自动操作的账号。你在企业微信里已经回过的，这里可能看不出来。",
    noGroup: (n) => "没有找到群「" + n + "」。运行 shikigami wecom groups 看有哪些", several: (n) => "有几个群都对得上，写全名：" + n, noNumber: "没有这个编号。运行 shikigami wecom waiting 看有哪些",
  },
  en: {
    usage: "usage: shikigami wecom " + COMMANDS + "\nWeCom (beta): reads what WeCom passes on to WeChat and drafts replies. You send them yourself.",
    from: (n) => "WeCom: " + n, other: "Not a text message", stopped: "WeCom messages cannot be read",
    trouble: { no_cli: "wechat-use is not installed", old: "Your wechat-use cannot read messages from WeCom yet. That needs its next version", closed: "The WeChat that Shikigami uses is closed or not signed in", busy: "WeChat is busy; it is read again in a moment", shape: "The answer of wechat-use was not understood. Upgrade it and Shikigami", failed: "wechat-use failed. Run wechat-use doctor to see why" },
    none: "WeCom has not passed on any message yet. Follow your company's WeChat plugin with the WeChat that Shikigami uses, then set these two switches:",
    steps: ["You: in WeCom's notification settings, turn off “Receive messages only in WeCom”", "Your company's admin: in the WeChat plugin settings of the admin console, allow members to receive chat messages in WeChat"],
    still: "If both are set and still nothing comes, Shikigami may not recognise these messages yet: this has not been tried with a real account. Please tell us at https://github.com/leeguooooo/shikigami/issues/221, without any chat content.",
    reminder: "WeCom only passed on a reminder, without the text. Ask your admin to allow chat messages in WeChat, in the settings of the WeChat plugin.",
    note: "Shikigami never sends for you here and never operates WeCom, because WeCom restricts accounts that are automated. What you have already answered in WeCom may still show here.",
    noGroup: (n) => "No group “" + n + "”. shikigami wecom groups lists them", several: (n) => "Several groups match. Use the full name: " + n, noNumber: "No such number. shikigami wecom waiting lists them",
  },
  ja: {
    usage: "使い方: shikigami wecom " + COMMANDS.replace(/<name>/g, "<グループ名>").replace("<n>", "<番号>") + "\nWeCom（試用版）: WeCom から WeChat に転送されたメッセージを読み、返信の下書きを作ります。送信は自分で行います。",
    from: (n) => "WeCom: " + n, other: "テキスト以外のメッセージです", stopped: "WeCom のメッセージを読めません",
    trouble: { no_cli: "wechat-use が入っていません", old: "お使いの wechat-use はまだ WeCom のメッセージを読めません。次のバージョンで対応します", closed: "式神が使う WeChat が閉じているか、ログインしていません", busy: "WeChat が処理中です。少し後でもう一度読みます", shape: "wechat-use の応答を読み取れません。wechat-use と式神を更新してください", failed: "wechat-use でエラーが起きました。wechat-use doctor で確認してください" },
    none: "WeCom から転送されたメッセージはまだありません。式神が使う WeChat で会社の WeChat プラグインをフォローし、次の 2 つを設定してください。",
    steps: ["自分: WeCom の通知設定で「WeCom でのみメッセージを受信」をオフにする", "会社の管理者: 管理画面の WeChat プラグイン設定で、メンバーが WeChat でチャットを受信できるようにする"],
    still: "両方設定しても届かない場合、式神がまだメッセージを認識できていない可能性があります。この機能は実際のアカウントでは未検証です。https://github.com/leeguooooo/shikigami/issues/221 でお知らせください。チャットの内容は書かないでください。",
    reminder: "WeCom から届いたのは通知だけで、本文がありません。WeChat プラグインの設定でチャットの受信を許可するよう、管理者に頼んでください。",
    note: "WeCom は自動操作されたアカウントを制限するため、式神は代わりに送信せず、WeCom も操作しません。WeCom で返信済みのものが、ここに残ることがあります。",
    noGroup: (n) => "グループ「" + n + "」が見つかりません。shikigami wecom groups で一覧を確認できます", several: (n) => "複数のグループが当てはまります。正式な名前を指定してください: " + n, noNumber: "その番号はありません。shikigami wecom waiting で確認できます",
  },
  es: {
    usage: "uso: shikigami wecom " + COMMANDS.replace(/<name>/g, "<nombre>") + "\nWeCom (beta): lee lo que WeCom reenvía a WeChat y prepara respuestas. Las envías tú.",
    from: (n) => "WeCom: " + n, other: "No es un mensaje de texto", stopped: "No se pueden leer los mensajes de WeCom",
    trouble: { no_cli: "wechat-use no está instalado", old: "Tu wechat-use aún no puede leer los mensajes de WeCom. Hace falta su próxima versión", closed: "El WeChat que usa Shikigami está cerrado o sin sesión", busy: "WeChat está ocupado; se vuelve a leer en un momento", shape: "No se entendió la respuesta de wechat-use. Actualízalo, y también Shikigami", failed: "wechat-use falló. Ejecuta wechat-use doctor para ver por qué" },
    none: "WeCom aún no ha reenviado ningún mensaje. Sigue el complemento de WeChat de tu empresa con el WeChat que usa Shikigami y ajusta estas dos opciones:",
    steps: ["Tú: en los avisos de WeCom, desactiva «Recibir mensajes solo en WeCom»", "El administrador de tu empresa: en el complemento de WeChat de la consola, permite recibir los chats en WeChat"],
    still: "Si ambas están ajustadas y sigue sin llegar nada, puede que Shikigami aún no reconozca estos mensajes: no se ha probado con una cuenta real. Cuéntanoslo en https://github.com/leeguooooo/shikigami/issues/221, sin contenido de los chats.",
    reminder: "WeCom solo reenvió un aviso, sin el texto. Pide al administrador que permita recibir los chats en WeChat, en los ajustes del complemento de WeChat.",
    note: "Aquí Shikigami nunca envía por ti ni maneja WeCom, porque WeCom restringe las cuentas automatizadas. Lo que ya respondiste en WeCom puede seguir apareciendo aquí.",
    noGroup: (n) => "No hay ningún grupo «" + n + "». shikigami wecom groups los muestra", several: (n) => "Coinciden varios grupos. Usa el nombre completo: " + n, noNumber: "Ese número no existe. shikigami wecom waiting los muestra",
  },
};
export const wecomTexts = (l: Locale): WecomTexts => texts[l];
