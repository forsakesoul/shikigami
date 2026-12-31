// Who is signed in to Lark. Everything that has to know asks here, as `lark-cli auth status` alone does not tell: after two
// hours the access has run out and it says needs_refresh, although lark-cli renews it by itself with the next request (#724).
import { spawnSync } from "node:child_process";
import { invoke } from "../../invoke.ts";
import type { Locale } from "../../i18n.ts";
import { AppTrouble } from "../app-trouble.ts";
import { answered, LOOK_MS } from "../look.ts";
import type { CliResult, CliRun } from "../types.ts";

const STATUS = ["auth", "status", "--json"];
/** The request that lets lark-cli renew it: who am I. It needs no permission of its own. */
const RENEW = ["api", "GET", "/open-apis/authen/v1/user_info", "--as", "user"];
/** lark-cli gives Lark a minute. Ended before that, it may lose the only token it can renew with, and then the user really is signed out. */
const RENEW_MS = 90_000;
/** After a try that did not get through. Many ask, and each try can take long. */
const REST_MS = 30_000;

/** Nothing here may read like a lost sign-in: why() in calendar.ts and the counted faults go by the words. */
const words: Record<Locale, string> = {
  en: "Lark cannot be reached just now. Check the network, it goes on by itself",
  zh: "现在连不上飞书，新消息暂时没有人回。检查一下网络，通了会自己恢复",
  ja: "今は Lark に接続できません。ネットワークを確認してください。つながれば自動で再開します",
  es: "Ahora no se puede conectar con Lark. Revisa la red; después sigue solo",
};
/** Lark did not answer, so nobody knows whether the sign-in still holds. It does not count as expired. */
export class Unreached extends AppTrouble { constructor() { super(unreached); } }
export const unreached = (l: Locale): string => words[l];
/** Whether that is what a noted error says. The second kind is any other request that found no network (OncallApi.get). */
export const saysUnreached = (error: unknown): boolean => typeof error === "string" && (Object.values(words).includes(error) || / failed (?:network|timeout)$/.test(error));

export interface LarkUser { openId?: string; status?: string; available?: boolean }
export const signedIn = (user: LarkUser | undefined): user is LarkUser & { openId: string; status: string } => !!user?.openId && user.status === "ready";

const due = (user: LarkUser | undefined, only?: string): boolean => user?.status === "needs_refresh" && user.available !== false && !!user.openId && (only === undefined || user.openId === only);
const tried = new Map<string, number>(), going = new Map<string, Promise<CliResult>>();
function rested(bin: string): void {
  const age = Date.now() - (tried.get(bin) ?? 0);
  if (age >= 0 && age < REST_MS) throw new Unreached();
}
/** No network, no answer in time, or something that lark-cli itself calls passing. What Lark refuses is none of these. */
const passing = (r: CliResult): boolean => r.code === null || r.code === 4 || /"type"\s*:\s*"(?:network|internal)"|"retryable"\s*:\s*true/.test(r.stdout + r.stderr);
/** lark-cli forgets a sign-in that Lark refused to renew. One that still waits for it is judged by why. */
function after(bin: string, user: LarkUser | undefined, r: CliResult): LarkUser | undefined {
  if (user?.status === "needs_refresh" && passing(r)) { tried.set(bin, Date.now()); throw new Unreached(); }
  tried.delete(bin);
  return user;
}

/** The account as lark-cli has it, renewed first where that is due. only: another account is left as it is.
 * Two processes may ask at once: lark-cli renews behind a lock of its own, and the second finds it done. */
export function larkUser(bin: string, only?: string): LarkUser | undefined {
  const look = (): LarkUser | undefined => invoke(bin, STATUS).identities?.user;
  const user = look();
  if (!due(user, only)) return user;
  rested(bin);
  const r = spawnSync(bin, RENEW, { encoding: "utf8", timeout: RENEW_MS, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  return after(bin, look(), { code: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" });
}
/** The same, while everything else goes on. Whoever asks meanwhile waits for the same renewal; it goes on when they give up. */
export async function larkUserSoon(bin: string, run: (ms: number) => CliRun): Promise<LarkUser | undefined> {
  const look = async (): Promise<LarkUser | undefined> => {
    const r = answered(await run(LOOK_MS)(STATUS), "lark-cli", "lark");
    if (r.code !== 0) throw Error("lark-cli auth status failed (" + r.code + ")");
    return JSON.parse(r.stdout).identities?.user;
  };
  const user = await look();
  if (!due(user)) return user;
  let renewal = going.get(bin);
  if (!renewal) {
    rested(bin);
    renewal = run(RENEW_MS)(RENEW).finally(() => going.delete(bin));
    going.set(bin, renewal);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<CliResult>((done) => { timer = setTimeout(() => done({ code: null, stdout: "", stderr: "" }), LOOK_MS); });
  const r = await Promise.race([renewal, late]).finally(() => clearTimeout(timer));
  return after(bin, await look(), r);
}
