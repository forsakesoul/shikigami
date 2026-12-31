// Looking at the programs that chat apps are reached with. One that hangs or is broken holds up nothing but its own row.
import { APPS, type ChatApp, type Locale } from "../i18n.ts";
import { AppTrouble } from "./app-trouble.ts";
import type { CliResult } from "./types.ts";

/** So long a program has to say who is signed in. */
export const LOOK_MS = 8_000;
const words: Record<Locale, (program: string, app: string) => string> = {
  en: (p, a) => p + " does not answer, so the state of " + a + " is not known. The other apps go on",
  zh: (p, a) => p + " 没有回应，暂时查不到" + a + "的状态。不影响其他软件",
  ja: (p, a) => p + " が応答しないため、" + a + " の状態を確認できません。ほかのアプリには影響しません",
  es: (p, a) => p + " no responde y no se sabe el estado de " + a + ". Las demás apps siguen",
};
/** It was given up on. Says nothing about who is signed in. */
export class Silent extends AppTrouble {
  constructor(program: string, app: ChatApp) { super((l) => words[l](program, APPS[app][l])); }
}
/** The answer, where there was one in time. */
export function answered(r: CliResult, program: string, app: ChatApp): CliResult {
  if (r.code === null) throw new Silent(program, app);
  return r;
}
