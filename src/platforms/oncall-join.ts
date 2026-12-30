// Connecting a chat app from the Mac app, where that takes a key that the user pastes. A key comes in here once, on the
// pipe between the two, and goes nowhere but into its file.
import type { Locale } from "../i18n.ts";
import type { Joining } from "./lark/oncall-app.ts";
import type { Desk } from "./lark/oncall.ts";
import { SlackDesk } from "./oncall-slack.ts";
import { WhatsappDesk } from "./oncall-whatsapp.ts";
import { APPS_PAGE, connectSlack, disconnectSlack, hasAppToken, manifestLink, sayProblem, slackAccount } from "./slack/connect.ts";
import { slackTexts } from "./slack/setup.ts";
import { unlink, whatsappTexts } from "./whatsapp/connect.ts";
import { pairing } from "./oncall-whatsapp-pair.ts";
import { TelegramDesk } from "./oncall-telegram.ts";
import { TelegramSignIn, telegramAbout } from "./telegram/connect.ts";
import { telegramAccount, telegramLogout } from "./telegram/gramjs.ts";
import { words as telegramWords } from "./telegram/setup.ts";

export function joining(main: Desk, env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch, signIn = new TelegramSignIn(env)): Record<string, Joining> {
  const telegram = () => main.others.find((d): d is TelegramDesk => d instanceof TelegramDesk);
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
    telegram: {
      steps: true,
      where: (l) => ({ link: "", page: "", live: true, about: telegramAbout(l, telegramAccount(env)?.name) }),
      async connect(key: string, field: string | undefined, l: Locale) {
        const r = await signIn.step(key, field, l);
        if (r.done) telegram()?.ready();
        return r;
      },
      async disconnect(l: Locale) {
        signIn.end();
        // First of all nobody is answered any more. That must not keep the sign-in alive.
        try { telegram()?.disconnected(); } catch { /* the service stops without a sign-in */ }
        const { ended } = await telegramLogout(env);
        return { done: true, text: ended ? telegramWords[l].gone : telegramWords[l].kept };
      },
    },
    whatsapp: {
      steps: true,
      where: (l) => ({ link: "", page: "", live: true, about: whatsappTexts[l].about }),
      async connect(_key: string, field: string | undefined, l: Locale) {
        const step = await pair.step(field, l);
        if (step.done) whatsapp()?.ready();
        return step;
      },
      async disconnect(l: Locale) {
        pair.stop();
        try { whatsapp()?.disconnected(); } catch { /* the service stops without an account */ }
        return { done: true, text: whatsappTexts[l][await unlink(env)] };
      },
    },
  };
}
