// Claude Code can hold what other programs send to a session until the user approves it (src/held.ts). Shikigami asks once
// whether to let such messages in from now on. ocs writes the setting, after a yes of the user and never before (#645).
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { localeOf, type Locale } from "../../i18n.ts";
import type { Desk } from "./oncall.ts";
import { all, ask, save, SELF } from "./oncall-ask.ts";
import { tell } from "./notify.ts";

export const inboundWords: Record<Locale, { title: string; text: string; how: string; done: string; also: string; failed: string }> = {
  zh: { title: "让 Claude 会话直接收消息吗？", text: "有会话把式神叫它的消息扣住了，要你逐条批准，5 分钟不批就作废。\n同意后会改 Claude 的一项设置（crossSessionInbound 设为 accept），改之前先备份。以后别的程序和别的会话发给 Claude 的消息都直接进去，不再经你批准，配对过的电脑发来的也一样。\n不同意就保持现状，也不再问。",
    how: "👍 同意，👎 不同意。", done: "已改好，Claude 会话以后直接收消息", also: "已经开着的会话要重启后才生效。某个项目自己设了扣住的，那里仍然要你批准。想改回去，跟一个会话说「把 Claude 设置里的 crossSessionInbound 去掉」。", failed: "Claude 的设置没有改成，消息仍然要你批准" },
  en: { title: "Let messages into Claude sessions?", text: "A session held a message with which Shikigami wanted to wake it. You have to approve each one within 5 minutes, or it is dropped.\nWith a yes one Claude setting is changed (crossSessionInbound becomes accept), after a backup. From then on, what other programs and sessions send to Claude goes straight in without your approval, also from paired computers.\nWith a no everything stays as it is, and you are not asked again.",
    how: "👍 yes, 👎 no.", done: "Done: Claude sessions take in messages from now on", also: "Sessions that are open now need a restart first. A project that is set to hold them still needs your approval. To undo it, tell a session “remove crossSessionInbound from my Claude settings”.", failed: "The Claude setting was not changed: messages still need your approval" },
  ja: { title: "Claude のセッションがそのままメッセージを受け取るようにしますか？", text: "式神がセッションを起こすためのメッセージが保留されました。1 件ずつ承認が必要で、5 分以内に承認しないと破棄されます。\n承認すると、バックアップを取ってから Claude の設定を 1 つ変更します（crossSessionInbound を accept に）。以後、ほかのプログラムやセッション、ペアリング済みのパソコンから Claude へのメッセージは承認なしで届きます。\n却下すると今のままで、もう聞きません。",
    how: "👍 承認、👎 却下。", done: "変更しました。Claude のセッションは今後そのまま受け取ります", also: "開いているセッションは再起動後に有効になります。保留に設定しているプロジェクトでは、引き続き承認が必要です。元に戻すには、セッションに「Claude の設定から crossSessionInbound を消して」と伝えてください。", failed: "Claude の設定を変更できませんでした。メッセージには引き続き承認が必要です" },
  es: { title: "¿Dejar entrar mensajes en las sesiones de Claude?", text: "Una sesión retuvo un mensaje con el que Shikigami quería despertarla. Tienes que aprobar cada uno en 5 minutos o se descarta.\nSi dices que sí, se cambia un ajuste de Claude (crossSessionInbound pasa a accept), con copia de seguridad. Desde entonces, lo que otros programas y sesiones envían a Claude entra sin tu aprobación, también desde ordenadores emparejados.\nSi dices que no, todo queda igual y no se vuelve a preguntar.",
    how: "👍 sí, 👎 no.", done: "Hecho: las sesiones de Claude reciben los mensajes desde ahora", also: "Las sesiones ya abiertas necesitan reiniciarse. Un proyecto configurado para retenerlos sigue necesitando tu aprobación. Para deshacerlo, di a una sesión «quita crossSessionInbound de mis ajustes de Claude».", failed: "No se cambió el ajuste de Claude: los mensajes siguen necesitando tu aprobación" },
};
const lang = (desk: Desk): Locale => localeOf(desk.get("locale"));

/** The setting is there already: then a project of its own holds the messages, and a yes would change nothing. */
export function letsIn(home = homedir()): boolean {
  try { return (JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8")) as { crossSessionInbound?: unknown }).crossSessionInbound === "accept"; } catch { return false; }
}
/** The user takes the yes back in the app: that one setting goes, and the file is copied first. False when it could not be done. */
export function shutInbound(home = homedir(), at = Date.now()): boolean {
  const path = join(home, ".claude", "settings.json");
  try {
    const { crossSessionInbound: _, ...rest } = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    copyFileSync(path, path + ".shikigami-backup-" + at);
    writeFileSync(path, JSON.stringify(rest, null, 2) + "\n"); // in place: it may be a link to where the user keeps such files
  } catch { return false; }
  return !letsIn(home);
}
/** Asks once for this computer. True while the question waits for an answer. */
export async function offerInbound(desk: Desk, at = Date.now(), there: () => boolean = letsIn): Promise<boolean> {
  if (!desk.isSetUp()) return false;
  if (all(desk).some((a) => a.inbound && a.state === "open")) return true;
  if (desk.get<number | null>("inbound-asked") || there()) return false;
  desk.set("inbound-asked", at);
  await ask(desk, SELF, inboundWords[lang(desk)].title + "\n" + inboundWords[lang(desk)].text, at, undefined, { inbound: true });
  return true;
}
/** After a yes: once, whatever comes of it, and the user hears what came of it. */
export async function letIn(desk: Desk, at = Date.now(), there: () => boolean = letsIn): Promise<void> {
  for (const a of all(desk)) {
    if (!a.inbound || a.back || a.state === "open") continue;
    save(desk, { ...a, back: true, told: true });
    if (a.state !== "yes") continue;
    // Its exit also speaks of other findings, so what counts is the setting.
    await desk.exec("ocs", "doctor", "--accept-messages").catch(() => null);
    const w = inboundWords[lang(desk)], ok = there();
    await tell(desk, ok ? w.done + "\n" + w.also : "⚠️ " + w.failed, { tier: ok ? "fyi" : "fault", title: ok ? w.done : w.failed, ...(ok ? { body: w.also } : {}) }, at).catch(() => {});
  }
}
