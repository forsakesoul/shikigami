// Connecting a chat app from the Mac app, step by step. What the user types comes in here once, on the pipe between the
// two, and goes nowhere but into its file.
import { detectLang, type Locale } from "../i18n.ts";
import { forgetUnseen } from "./lark/free.ts";
import { LarkSignIn, larkSignInDeps } from "./lark/lark-signin.ts";
import { setup } from "./lark/oncall-setup.ts";
import type { Joining } from "./lark/oncall-app.ts";
import { sameUser } from "./lark/moved.ts";
import type { Desk } from "./lark/oncall.ts";
import { SlackDesk } from "./oncall-slack.ts";
import { WhatsappDesk } from "./oncall-whatsapp.ts";
import { disconnectSlack, hasAppToken, slackAccount } from "./slack/connect.ts";
import { signInDeps, SlackSignIn } from "./slack/signin.ts";
import { signInWords } from "./slack/signin-words.ts";
import { slackTexts } from "./slack/setup.ts";
import { lookAtBoxes } from "./oncall-mail.ts";
import { MailSignIn, mailSignInDeps } from "./mail/signin.ts";
import { unlink, whatsappTexts } from "./whatsapp/connect.ts";
import { pairing } from "./oncall-whatsapp-pair.ts";
import { DingtalkDesk, dingtalkDesk } from "./oncall-dingtalk.ts";
import { DingtalkSignIn, signInDeps as dingtalkDeps } from "./dingtalk/signin.ts";
import { TelegramDesk } from "./oncall-telegram.ts";
import { TelegramSignIn, telegramAbout } from "./telegram/connect.ts";
import { telegramAccount, telegramLogout } from "./telegram/gramjs.ts";
import { FrontDesk } from "../front/desk.ts";
import { frontTexts } from "../front/words.ts";
import { readBot } from "./telegram/bot.ts";
import { BotSignIn, dropBot } from "./telegram/bot-connect.ts";
import { words as telegramWords } from "./telegram/setup.ts";

export function joining(main: Desk, env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch, signIn = new TelegramSignIn(env), slackIn?: SlackSignIn, dingtalkIn = dingtalkDeps(env), larkIn = larkSignInDeps(env)): Record<string, Joining> {
  const me = () => { try { return main.api.identity(); } catch { return undefined; } };
  const lark = new LarkSignIn({
    had: () => !!main.plan(),
    ready: () => { const who = me(), plan = main.plan(); return who !== undefined && (!plan || plan.owner === who); },
    async take() {
      const plan = main.plan(), who = main.api.identity();
      if (plan?.owner === who) return undefined;
      if (plan && !(await sameUser(main, who))) return "other";
      try { await main.configure(); } catch (e) { if (e instanceof Error && e.message === setup[detectLang()].notes) return "notes"; throw e; }
      return undefined;
    },
    granted: () => forgetUnseen(main),
  }, larkIn);
  const dingtalk = new DingtalkSignIn(() => {
    let d = main.others.find((d): d is DingtalkDesk => d instanceof DingtalkDesk);
    // Installed just now. The service finds it by itself within a minute.
    if (!d && (d = dingtalkDesk(env) ?? undefined)) { d.main = main; main.others.push(d); }
    if (!d) throw Error("no dws");
    d.ready();
  }, dingtalkIn);
  const telegram = () => main.others.find((d): d is TelegramDesk => d instanceof TelegramDesk);
  const pair = pairing(env), whatsapp = () => main.others.find((d): d is WhatsappDesk => d instanceof WhatsappDesk);
  const desk = () => main.others.find((d): d is SlackDesk => d instanceof SlackDesk);
  const front = new FrontDesk(env), botIn = new BotSignIn(front, fetchImpl);
  const mail = new MailSignIn(mailSignInDeps(env), () => lookAtBoxes(env));
  const slack = slackIn ?? new SlackSignIn(env, () => desk()?.ready(), signInDeps(env, fetchImpl));
  return {
    lark: {
      where: () => ({ live: true, about: "" }),
      connect: (_key: string, field: string | undefined, l: Locale) => lark.step(field, l),
      // The sign-in is that of the user's own lark-cli: it is not ended from here.
      disconnect: async () => ({ done: false, text: "" }),
    },
    dingtalk: {
      where: () => ({ live: true, about: "" }),
      connect: (_key: string, field: string | undefined, l: Locale) => dingtalk.step(field, l),
      // The sign-in is that of the user's own dws, which other programs may use: it is not ended from here.
      disconnect: async () => ({ done: false, text: "" }),
    },
    mail: {
      where: () => ({ live: false, about: "" }),
      connect: (key: string, field: string | undefined, l: Locale) => mail.step(key, field, l),
      // There may be several mailboxes, and mail-use serves other programs too: none is let go of from here.
      disconnect: async () => ({ done: false, text: "" }),
    },
    slack: {
      where: (l) => {
        const w = signInWords[l], live = hasAppToken(env), channels = slackAccount(env)?.channels === true;
        return { live, about: w.on(live, channels), ...(!channels ? { more: { label: w.more, next: "wide" } } : !live ? { more: { label: w.faster, next: "start" } } : {}) };
      },
      connect: (key: string, field: string | undefined, l: Locale) => slack.step(key, field, l),
      async disconnect(l: Locale) {
        slack.stop();
        try { desk()?.disconnected(); } catch { /* the service stops without a key */ }
        const { revoked } = await disconnectSlack(env, fetchImpl);
        return { done: true, text: revoked ? slackTexts(l).gone : slackTexts(l).kept };
      },
    },
    telegram: {
      where: (l) => ({ live: true, about: telegramAbout(l, telegramAccount(env)?.name) }),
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
    // The bot of the front desk. It stands beside the own account: each is connected and let go of alone.
    "telegram-bot": {
      where: (l) => ({ live: false, about: frontTexts[l].about(readBot(env)?.username ?? ""), more: { label: frontTexts[l].more, next: "group" } }),
      connect: (key: string, field: string | undefined, l: Locale) => botIn.step(key, field, l),
      async disconnect(l: Locale) { dropBot(front); return { done: true, text: frontTexts[l].gone }; },
    },
    whatsapp: {
      where: (l) => ({ live: true, about: whatsappTexts[l].about }),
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
