// What reads the chat apps for the sessions that wait there, for the app's settings: whether it starts when the user signs
// in to this computer, how often it looks, X, and the hooks in Claude Code and Codex. All of it could only be set by
// commands before (#671).
import { readFileSync } from "node:fs";
import { selfCommand } from "../idle.ts";
import { autostartState } from "../lan-autostart.ts";
import { ocsHome } from "../store.ts";
import { platformAutostartPlan, type PollerRecord } from "../wake-cli.ts";
import { pollerPath } from "../wake.ts";
import { installLarkHook, larkHookCommand, larkHookState, larkHookTargets, uninstallLarkHook } from "./lark/hooks.ts";
import type { Receiving } from "./lark/oncall-app.ts";
import { cliRunner } from "./run.ts";
import type { CliRun } from "./types.ts";
import { changeX, xSettings } from "./x/settings.ts";

/** On Windows it takes a program to look. */
const KEPT_MS = process.platform === "win32" ? 60_000 : 5_000;

/** on, off, or stale: the login item starts another copy. Written with the usual home named or left out it is the same. */
export function startsAtLogin(app: string, env: NodeJS.ProcessEnv, home?: string): "on" | "off" | "stale" | undefined {
  const states = [env, { ...env, OCS_HOME: ocsHome(env) }].map((e) => { const plan = home === undefined ? platformAutostartPlan(app, e) : platformAutostartPlan(app, e, process.platform, home); return plan && autostartState(plan); });
  if (states[0] === null) return undefined;
  return states.find((s) => s === "on") ?? states[0]!;
}

/** Seconds between two looks, while one runs. */
function every(app: string, env: NodeJS.ProcessEnv): number | undefined {
  try {
    const r = JSON.parse(readFileSync(pollerPath(env, app), "utf8")) as PollerRecord;
    process.kill(r.pid, 0);
    return Number.isFinite(r.interval) ? r.interval : undefined;
  } catch { return undefined; }
}

export function receivePage(env: NodeJS.ProcessEnv = process.env, now = Date.now, run: CliRun = (args) => { const [bin, ...self] = selfCommand(); return cliRunner(bin!, env, 120_000)([...self, ...args]); }): Receiving {
  let kept: { at: number; for: string; view: object } | undefined, busy = "", failed = "";
  const page: Receiving = {
    changed: () => {},
    view(apps) {
      const key = apps.join();
      if (kept && kept.for === key && now() - kept.at < KEPT_MS) return kept.view;
      const x = xSettings(env), hooks = larkHookTargets(env).flatMap((t) => { const on = larkHookState(t.path); return on === undefined ? [] : [{ host: t.host, on }]; });
      const view = {
        apps: apps.flatMap((app) => { const auto = startsAtLogin(app, env), n = every(app, env); return auto === undefined ? [] : [{ app, auto, ...(n === undefined ? {} : { every: n }) }]; }),
        ...(process.platform === "win32" ? {} : { x: { on: x.on, browser: x.browser, comments: x.comments, ...(x.on && x.stopped ? { stopped: x.stopped.reason } : {}) } }),
        hooks, ...(busy ? { busy } : {}), ...(failed ? { failed } : {}),
      };
      kept = { at: now(), for: key, view };
      return view;
    },
    act(verb, id, on) {
      const fresh = () => { kept = undefined; page.changed(); };
      const command = (...args: string[]) => {
        if (busy) return false;
        busy = id; failed = "";
        void run(args).then((r) => r.code === 0, () => false).then((ok) => { busy = ""; failed = ok ? "" : id; fresh(); });
        fresh();
        return true;
      };
      if (verb === "in-auto") return /^[a-z]+$/.test(id) && platformAutostartPlan(id, env) !== null && command(id, "autostart", on ? "on" : "off");
      if (verb === "in-hook") {
        const t = larkHookTargets(env).find((t) => t.host === id);
        if (!t) return false;
        const done = on ? installLarkHook(t.path, larkHookCommand(), now()) : uninstallLarkHook(t.path, now());
        fresh();
        return done.ok;
      }
      if (verb === "in-x" && id === "comments") { changeX(env, (s) => { s.comments = on; }); fresh(); return true; }
      if (verb === "in-x" && id === "x") {
        const { browser } = xSettings(env);
        return on ? browser !== "" && command("x", "on", "--browser", browser) : command("x", "off");
      }
      return false;
    },
  };
  return page;
}
