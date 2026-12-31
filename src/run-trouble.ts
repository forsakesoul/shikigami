// Why a run of the AI came to nothing. Only the kind of reason leaves this file, never what it wrote.
import type { Locale } from "./i18n.ts";

/** quota: the user's allowance is used up. model: this account may not use the model. signin: not signed in. key: its settings take a key from a variable that is not there. net: its server cannot be reached. old: this version cannot be confined, so it was not started. start: it did not start at all, or there is none. failed: something else. */
const TROUBLES = ["quota", "model", "signin", "key", "net", "start", "old", "failed"] as const;
export type RunTrouble = (typeof TROUBLES)[number];
/** The kind of trouble that a result or an error says itself. */
export const troubleIn = (x: unknown): RunTrouble | undefined => TROUBLES.find((t) => t === (x as { trouble?: unknown } | null | undefined)?.trouble);
/** Why there is no draft: "run" when no more is known. */
export const whyRun = (t: RunTrouble | undefined): "run" | Exclude<RunTrouble, "failed"> => (t === undefined || t === "failed" ? "run" : t);
/** For the user. failed has no words of its own: what did not come back says it. */
export const troubleText: Record<Locale, Record<Exclude<RunTrouble, "failed">, string>> = {
  zh: { quota: "AI 额度用完了，没有写", model: "AI 现在的模型用不了，没有写", signin: "AI 没有登录，没有写", key: "AI 缺 key，没有写。到 App 的设置里看缺哪个", net: "AI 连不上它的服务器，没有写。检查网络和代理", start: "AI 打不开，或者没装，没有写", old: "这个版本的 AI 工具不支持受限运行，没有写。请先升级" },
  en: { quota: "Nothing was written: your AI allowance is used up", model: "Nothing was written: the AI cannot use its current model", signin: "Nothing was written: the AI is not signed in", key: "Nothing was written: the AI has no key. The settings of the app say which one is missing", net: "Nothing was written: the AI cannot reach its server. Check the network and the proxy", start: "Nothing was written: the AI does not start or is not installed", old: "Nothing was written: this version of the AI tool cannot run confined. Upgrade it first" },
  ja: { quota: "AI の利用枠を使い切ったため、作成していません", model: "AI の今のモデルが使えないため、作成していません", signin: "AI にログインしていないため、作成していません", key: "AI のキーがないため、作成していません。足りないものはアプリの設定で確認できます", net: "AI がサーバーに接続できないため、作成していません。ネットワークとプロキシを確認してください", start: "AI を起動できないため、作成していません", old: "このバージョンの AI ツールは制限付きの実行に対応していないため、作成していません。先に更新してください" },
  es: { quota: "No se escribió nada: se agotó tu cuota de IA", model: "No se escribió nada: la IA no puede usar su modelo actual", signin: "No se escribió nada: la IA no tiene la sesión iniciada", key: "No se escribió nada: a la IA le falta la clave. Los ajustes de la app dicen cuál", net: "No se escribió nada: la IA no llega a su servidor. Revisa la red y el proxy", start: "No se escribió nada: la IA no arranca", old: "No se escribió nada: esta versión de la IA no admite la ejecución restringida. Actualízala primero" },
};

export function kindOf(error: string): RunTrouble {
  if (/^curl: \(7\)/m.test(error)) return "start";
  if (/missing environment variable|environment variable.{0,80}(?:not set|not found|is missing|is required)|no api.?key (?:found|provided|configured)|api.?key.{0,20}(?:is missing|is required|not set)/i.test(error)) return "key";
  if (/unsupported_country|country, region, or territory/i.test(error)) return "net";
  if (/usage.?limit|quota|insufficient_|rate.?limit|too many requests|hit your .{0,30}limit|credit balance|free.?limit|"?status"?:\s*429/i.test(error)) return "quota";
  if (/invalid model selection|model_not_found|model.{0,120}not found|model.{0,80}(?:not supported|(?:does|may) not exist|not available|no access)/i.test(error)) return "model";
  if (/unauthori[sz]ed|"?status"?:\s*401|not logged in|authentication|provider\.auth|please run \/login|log ?in again|refresh.?token|invalid.{0,20}(?:token|api.?key)/i.test(error)) return "signin";
  if (/error sending request|stream disconnected|connection (?:refused|reset|closed|error|timed out)|connect(?:ion)? (?:error|timeout)|could not (?:resolve|connect)|failed to (?:connect|lookup)|dns error|ECONN\w+|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|network.{0,20}(?:error|unreachable)|unable to connect|fetch failed|proxy.{0,40}(?:error|refused|407|authentication)|certificate/i.test(error)) return "net";
  return "failed";
}
