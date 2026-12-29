import { detectLang, type Locale } from "../i18n.ts";

/** Why a chat app gave up, in the language of whoever reads it. login: the user has to sign in. */
export class AppTrouble extends Error {
  constructor(readonly text: (l: Locale) => string, readonly login = false) { super(text(detectLang())); }
}
