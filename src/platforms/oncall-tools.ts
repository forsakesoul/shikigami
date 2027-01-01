// The page of tools beside on-call: what of on-call depends on a tool, and how a session that tries one out stands.
import { Sessions, systemDeps } from "../sessions/index.ts";
import { checkTool, lookAtTools, raiseTool } from "../keep-tools.ts";
import { shortTools, toolState } from "../tool-state.ts";
import { toolDeps, Tools } from "../tools.ts";
import { readState } from "../wake.ts";
import { chatPlatform } from "./index.ts";
import type { Accounts, Toolbox } from "./lark/oncall-app.ts";
import type { Desk } from "./lark/oncall.ts";
import { project } from "./lark/oncall-session.ts";

export function toolsPage(desk: Desk, accounts?: Accounts, wecom?: Accounts): Toolbox {
  let past: Sessions | undefined;
  const look = (address: string) => {
    const now = (past ??= new Sessions(systemDeps())).history.doing(address);
    return now ? { done: now.stood?.state === "done", text: now.stood?.text ?? "" } : null;
  };
  const uses = (): Record<string, string[]> => {
    const mail = readState(process.env, chatPlatform("mail")).watches.some((w) => w.expires > Date.now()), douyin = accounts?.view() as { accounts?: unknown[] } | undefined;
    const wechat = [...(desk.others.some((d) => d.app === "wechat" && d.plan()) ? ["wechat"] : []), ...((wecom?.view() as { on?: boolean } | undefined)?.on ? ["wecom"] : [])];
    return { ocs: ["sessions"], ...(mail ? { "mail-use": ["mail"] } : {}), ...(douyin?.accounts?.length ? { "chrome-use": ["douyin"] } : {}), ...(wechat.length > 0 ? { "wechat-use": wechat } : {}) };
  };
  const env = process.env;
  return new Tools({ ...toolDeps(env, () => project(desk), look), short: () => shortTools(env), copies: () => Object.keys(toolState(env).copies), lookShort: () => lookAtTools(env), raised: (id, out) => checkTool(id, env, out), raise: (id) => raiseTool(id, env) }, uses);
}
