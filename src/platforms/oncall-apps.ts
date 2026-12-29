// The chat apps besides Lark that on-call answers in. The service, the App and the tab take them from here.
import type { ChatApp } from "../i18n.ts";
import type { Desk } from "./lark/oncall.ts";
import { dingtalkDesk } from "./oncall-dingtalk.ts";
import { wechatDesk } from "./oncall-wechat.ts";

/** A desk that runs in the service of another one. */
export type SideDesk = Desk & {
  /** Where people, requests and notifications are kept. */
  main?: Desk;
  /** Answers until the service stops. */
  follow(main: Desk): Promise<void>;
};
/** Each gives its desk, or null where its program is not installed. */
const SIDE: Record<Exclude<ChatApp, "lark">, () => SideDesk | null> = { wechat: wechatDesk, dingtalk: dingtalkDesk };

/** The main desk with those of the other chat apps beside it. */
export function withApps(main: Desk, side: Record<string, () => SideDesk | null> = SIDE): Desk {
  for (const make of Object.values(side)) {
    const desk = make();
    if (desk) { desk.main = main; main.others.push(desk); }
  }
  return main;
}
/** Starts all of them; what one does never holds up another. */
export function followApps(main: Desk): void {
  for (const desk of main.others) void (desk as SideDesk).follow(main);
}
