// Connecting a chat app from the Mac app, where that takes a key that the user pastes. A key comes in here once, on the
// pipe between the two, and goes nowhere but into its file.
import { detectLang, type Locale } from "../i18n.ts";
import type { Joining } from "./lark/oncall-app.ts";
import type { Desk } from "./lark/oncall.ts";
import { SlackDesk } from "./oncall-slack.ts";
import { WhatsappDesk } from "./oncall-whatsapp.ts";
import { APPS_PAGE, connectSlack, disconnectSlack, hasAppToken, manifestLink, sayProblem, slackAccount } from "./slack/connect.ts";
import { slackTexts } from "./slack/setup.ts";
import { unlink, whatsappTexts } from "./whatsapp/connect.ts";
import { pairing } from "./whatsapp/pair.ts";
import { linkedOnce, wacliPath, wacliRunner } from "./whatsapp/wacli.ts";

export function joining(main: Desk, env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): Record<string, Joining> {
  const pair = pairing(env), whatsapp = () => main.others.find((d): d is WhatsappDesk => d instanceof WhatsappDesk);
  const desk = () => main.others.find((d): d is SlackDesk => d instanceof SlackDesk);
  return {
    slack: {
      where: () => ({ link: manifestLink(), wide: manifestLink(true), channels: slackAccount(env)?.channels === true, page: APPS_PAGE, live: hasAppToken(env) }),
      async connect(key: string, field: "user" | "app" | "wide" | undefined, l: Locale) {
        const r = await connectSlack(key, env, field === "wide" ? "user" : field, fetchImpl, field === "wide");
        if (!r.ok) return { done: false, text: sayProblem(r, l) };
        desk()?.ready();
        return { done: true, live: r.live, text: r.dropped ? slackTexts(l).droppedApp : "" };
      },
      async disconnect(l: Locale) {
        try { desk()?.disconnected(); } catch { /* the service stops without a key */ }
        const { revoked } = await disconnectSlack(env, fetchImpl);
        return { done: true, text: revoked ? slackTexts(l).gone : slackTexts(l).kept };
      },
    },
    whatsapp: {
      steps: true,
      where: () => ({ link: "", page: "", live: true, about: whatsappTexts[detectLang()].about }),
      async connect(_key: string, field: string | undefined, l: Locale) {
        const step = await pair.step(field, l);
        if (step.done) whatsapp()?.ready();
        return step;
      },
      async disconnect(l: Locale) {
        pair.stop();
        try { whatsapp()?.disconnected(); } catch { /* the service stops without an account */ }
        const bin = linkedOnce(env) ? wacliPath(env) : null;
        return { done: true, text: bin === null ? whatsappTexts[l].none : (await unlink(wacliRunner(bin, env), env)) ? whatsappTexts[l].gone : whatsappTexts[l].kept };
      },
    },
  };
}
