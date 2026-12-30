// The user's yes to one plugin run, asked over on-call (src/plugins.ts).
import type { Consent, RequestText } from "../../plugins.ts";
import { pluginWords } from "../../plugin-words.ts";
import { localeOf } from "../../i18n.ts";
import { Desk, receiverRunning } from "./oncall.ts";
import { agreedRun, askRun, useRun } from "./oncall-ask.ts";

export function pluginConsent(desk: Desk = new Desk(), running: () => boolean = receiverRunning): Consent {
  const lang = () => localeOf(desk.get("locale"));
  return {
    unavailable: () => (desk.isSetUp() && running() ? undefined : pluginWords[lang()].noOncall),
    agreed: (hash) => agreedRun(desk, hash),
    use: (id) => useRun(desk, id),
    request: (owner, hash, about: RequestText) => askRun(desk, owner, hash, pluginWords[lang()].request(about) + "\n" + pluginWords[lang()].approve + "\n" + hash.slice(0, 8)),
  };
}
