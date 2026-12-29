// Connecting a chat app from the Mac app, where that takes a key that the user pastes. A key comes in here once, on the
// pipe between the two, and goes nowhere but into its file.
import type { Locale } from "../i18n.ts";
import type { Joining } from "./lark/oncall-app.ts";
import type { Desk } from "./lark/oncall.ts";
import { SlackDesk } from "./oncall-slack.ts";
import { APPS_PAGE, connectSlack, disconnectSlack, hasAppToken, manifestLink, sayProblem, slackAccount } from "./slack/connect.ts";
import { slackTexts } from "./slack/setup.ts";

export function joining(main: Desk, env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): Record<string, Joining> {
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
  };
}
