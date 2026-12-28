// Why a run of Codex came to nothing. Only the kind of reason leaves this file, never what Codex wrote.
import type { Locale } from "../../i18n.ts";

/** quota: the user's allowance is used up. model: this account may not use the model. signin: not signed in. old: this Codex cannot be confined, so it was not started. start: Codex did not start at all. failed: something else. */
const TROUBLES = ["quota", "model", "signin", "start", "old", "failed"] as const;
export type RunTrouble = (typeof TROUBLES)[number];
/** The kind of trouble that a result or an error says itself. */
export const troubleIn = (x: unknown): RunTrouble | undefined => TROUBLES.find((t) => t === (x as { trouble?: unknown } | null | undefined)?.trouble);
/** Why there is no draft: "run" when no more is known. */
export const whyRun = (t: RunTrouble | undefined): "run" | Exclude<RunTrouble, "failed"> => (t === undefined || t === "failed" ? "run" : t);
/** For the user. failed has no words of its own: what did not come back says it. */
export const troubleText: Record<Locale, Record<Exclude<RunTrouble, "failed">, string>> = {
  zh: { quota: "Codex 额度用完了，没有写", model: "Codex 现在的模型用不了，没有写", signin: "Codex 没有登录，没有写", start: "Codex 打不开，没有写", old: "这台电脑上的 Codex 不支持受限运行，没有写。请先升级 Codex" },
  en: { quota: "Nothing was written: your Codex allowance is used up", model: "Nothing was written: Codex cannot use its current model", signin: "Nothing was written: Codex is not signed in", start: "Nothing was written: Codex does not start", old: "Nothing was written: this Codex cannot run confined. Upgrade Codex first" },
  ja: { quota: "Codex の利用枠を使い切ったため、作成していません", model: "Codex の今のモデルが使えないため、作成していません", signin: "Codex にログインしていないため、作成していません", start: "Codex を起動できないため、作成していません", old: "この Codex は制限付きの実行に対応していないため、作成していません。先に Codex を更新してください" },
  es: { quota: "No se escribió nada: se agotó tu cuota de Codex", model: "No se escribió nada: Codex no puede usar su modelo actual", signin: "No se escribió nada: Codex no tiene la sesión iniciada", start: "No se escribió nada: Codex no arranca", old: "No se escribió nada: este Codex no admite la ejecución restringida. Actualiza Codex primero" },
};

export function kindOf(error: string): RunTrouble {
  if (/usage.?limit|quota|insufficient_|rate.?limit|too many requests|"?status"?:\s*429/i.test(error)) return "quota";
  if (/model_not_found|model.{0,80}(?:not supported|does not exist|not available|no access)/i.test(error)) return "model";
  if (/unauthori[sz]ed|"?status"?:\s*401|not logged in|log ?in again|refresh.?token|invalid.{0,20}(?:token|api.?key)/i.test(error)) return "signin";
  return "failed";
}
