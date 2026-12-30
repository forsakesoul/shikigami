// Connecting Slack: an app of the user's own, made from a link that fills everything in, and its tokens.
// Tokens come in through standard input or the app's field, never as an argument, and nothing here prints or logs one.
import { createHash, randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { Locale } from "../../i18n.ts";
import { slackTokenPath } from "./chat.ts";

/** What on-call in direct chats needs. Nothing about channels is asked for unless the user wants it there too. */
export const DIRECT_SCOPES = ["im:history", "im:read", "im:write", "users:read", "chat:write"] as const;
/** For answering in channels where the user is mentioned. Slack has no permission for the mentions alone. */
export const CHANNEL_SCOPES = ["channels:history", "channels:read", "groups:history", "groups:read"] as const;
export const APPS_PAGE = "https://api.slack.com/apps";

/** What the app is and may do. */
export const manifest = (channels = false) => ({
  display_information: { name: "Shikigami", description: "Answers for me, from my own computer" },
  oauth_config: { scopes: { user: [...DIRECT_SCOPES, ...(channels ? CHANNEL_SCOPES : [])] } },
  settings: { event_subscriptions: { user_events: ["message.im", ...(channels ? ["message.channels", "message.groups"] : [])] }, org_deploy_enabled: false, socket_mode_enabled: true, token_rotation_enabled: false },
});
/** Opens Slack's page for a new app with all of it filled in. */
export const manifestLink = (channels = false): string => APPS_PAGE + "?new_app=1&manifest_json=" + encodeURIComponent(JSON.stringify(manifest(channels)));

export interface SlackAccount { team: string; user: string; teamName: string; name: string; /** It may read channels. */ channels?: true; /** Of the token it was read with. */ print: string }
const printOf = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 16);
const folder = (env: NodeJS.ProcessEnv) => join(env.HOME || homedir(), ".config", "shikigami");
export const userTokenFile = (env: NodeJS.ProcessEnv): string => env.OCS_SLACK_TOKEN_FILE || join(folder(env), "slack-token");
export const appTokenFile = (env: NodeJS.ProcessEnv): string => join(dirname(userTokenFile(env)), "slack-app-token");
export const hasAppToken = (env: NodeJS.ProcessEnv): boolean => existsSync(appTokenFile(env));
const accountFile = (env: NodeJS.ProcessEnv): string => join(dirname(userTokenFile(env)), "slack-account.json");

/** Who is connected, without the network. Null: nobody, or the token was changed since. */
export function slackAccount(env: NodeJS.ProcessEnv = process.env): SlackAccount | null {
  const path = slackTokenPath(env);
  if (path === null) return null;
  try {
    const a = JSON.parse(readFileSync(accountFile(env), "utf8")) as SlackAccount;
    return a.print === printOf(readFileSync(path, "utf8").trim()) && /^T[A-Z0-9]+$/.test(a.team) && /^[UW][A-Z0-9]+$/.test(a.user) ? a : null;
  } catch { return null; }
}
/** Who was connected last, whatever became of the token. */
function lastAccount(env: NodeJS.ProcessEnv): SlackAccount | null { try { return JSON.parse(readFileSync(accountFile(env), "utf8")) as SlackAccount; } catch { return null; } }
function keep(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = path + "." + randomUUID().slice(0, 8);
  writeFileSync(tmp, text, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, path);
}

/** The app that was made last. It holds no secret and outlives a disconnection, so that connecting again does not make another: a free workspace has room for ten. */
const madeFile = (env: NodeJS.ProcessEnv): string => join(dirname(userTokenFile(env)), "slack-app.json");
export function madeApp(env: NodeJS.ProcessEnv, team: string): string | null {
  try { const a = JSON.parse(readFileSync(madeFile(env), "utf8")) as { team?: unknown; app?: unknown }; return a.team === team && typeof a.app === "string" && /^A[A-Z0-9]+$/.test(a.app) ? a.app : null; } catch { return null; }
}
export const keepApp = (env: NodeJS.ProcessEnv, team: string, app: string): void => keep(madeFile(env), JSON.stringify({ team, app }) + "\n");

type Kind = "user" | "app" | "bot" | "none";
/** Goes by the start, which Slack gives each kind. */
export const kindOf = (token: string): Kind =>
  /^(?:xoxe\.)?xoxp-[\w-]{10,}$/.test(token) ? "user" : /^xapp-[\w-]{10,}$/.test(token) ? "app" : /^(?:xoxe\.)?xoxb-/.test(token) ? "bot" : "none";

export type Problem = "bot" | "wantUser" | "wantApp" | "none" | "first" | "refused" | "refusedApp" | "scopes" | "offline";
export type Connected = { ok: true; account: SlackAccount; live: boolean; /** Another account than before: the App-Level Token of the old one was dropped. */ dropped?: true } | { ok: false; problem: Problem; missing?: string[] };

const problems: Record<Locale, Record<Problem, string>> = {
  en: {
    bot: "That is the Bot token. Copy the one called User OAuth Token, on the page OAuth & Permissions. It starts with xoxp-",
    wantUser: "That is the App-Level Token. Here goes the User OAuth Token, on the page OAuth & Permissions. It starts with xoxp-",
    wantApp: "That is the User OAuth Token. Here goes the App-Level Token, on the page Basic Information. It starts with xapp-",
    none: "That is no Slack token. The User OAuth Token starts with xoxp-, the App-Level Token with xapp-",
    first: "Connect with the User OAuth Token first. It starts with xoxp-",
    refused: "Slack does not accept this token. Install the app to your workspace again and copy the new one",
    refusedApp: "Slack does not accept this App-Level Token. Make a new one with the scope connections:write",
    scopes: "The Slack app lacks permissions. Make it anew with the link, or add these under User Token Scopes and install it again:",
    offline: "Slack cannot be reached. Check the network and try again",
  },
  zh: {
    bot: "这是 Bot Token。要复制的是 OAuth & Permissions 页面上的 User OAuth Token，以 xoxp- 开头",
    wantUser: "这是 App-Level Token。这里要贴 OAuth & Permissions 页面上的 User OAuth Token，以 xoxp- 开头",
    wantApp: "这是 User OAuth Token。这里要贴 Basic Information 页面上的 App-Level Token，以 xapp- 开头",
    none: "这不是 Slack 的 token。User OAuth Token 以 xoxp- 开头，App-Level Token 以 xapp- 开头",
    first: "先贴 User OAuth Token，以 xoxp- 开头",
    refused: "Slack 不认这个 token。把应用重新安装到工作区，再复制新的",
    refusedApp: "Slack 不认这个 App-Level Token。重新生成一个，权限选 connections:write",
    scopes: "这个 Slack 应用缺权限。用链接重新建一个，或者在 User Token Scopes 里加上这些再重新安装：",
    offline: "连不上 Slack，检查网络后再试",
  },
  ja: {
    bot: "これは Bot Token です。OAuth & Permissions ページの User OAuth Token（xoxp- で始まるもの）をコピーしてください",
    wantUser: "これは App-Level Token です。ここには OAuth & Permissions ページの User OAuth Token（xoxp- で始まるもの）を貼り付けてください",
    wantApp: "これは User OAuth Token です。ここには Basic Information ページの App-Level Token（xapp- で始まるもの）を貼り付けてください",
    none: "Slack のトークンではありません。User OAuth Token は xoxp-、App-Level Token は xapp- で始まります",
    first: "先に User OAuth Token（xoxp- で始まるもの）を貼り付けてください",
    refused: "Slack がこのトークンを受け付けません。アプリをワークスペースに再インストールして、新しいトークンをコピーしてください",
    refusedApp: "Slack がこの App-Level Token を受け付けません。スコープ connections:write で作り直してください",
    scopes: "Slack アプリの権限が足りません。リンクから作り直すか、User Token Scopes に次を追加して再インストールしてください:",
    offline: "Slack に接続できません。ネットワークを確認してもう一度試してください",
  },
  es: {
    bot: "Ese es el Bot Token. Copia el User OAuth Token de la página OAuth & Permissions. Empieza por xoxp-",
    wantUser: "Ese es el App-Level Token. Aquí va el User OAuth Token de la página OAuth & Permissions. Empieza por xoxp-",
    wantApp: "Ese es el User OAuth Token. Aquí va el App-Level Token de la página Basic Information. Empieza por xapp-",
    none: "Eso no es un token de Slack. El User OAuth Token empieza por xoxp- y el App-Level Token por xapp-",
    first: "Conecta primero con el User OAuth Token. Empieza por xoxp-",
    refused: "Slack no acepta este token. Vuelve a instalar la app en tu espacio de trabajo y copia el nuevo",
    refusedApp: "Slack no acepta este App-Level Token. Crea otro con el permiso connections:write",
    scopes: "A la app de Slack le faltan permisos. Créala de nuevo con el enlace, o añade estos en User Token Scopes e instálala otra vez:",
    offline: "No se puede conectar con Slack. Revisa la red e inténtalo de nuevo",
  },
};
export const sayProblem = (r: { problem: Problem; missing?: string[] }, lang: Locale): string => problems[lang][r.problem] + (r.missing?.length ? " " + r.missing.join(", ") : "");

type Fetch = typeof fetch;
async function ask(method: string, token: string, fetchImpl: Fetch): Promise<{ body: Record<string, unknown>; scopes: string | null } | null> {
  try {
    const r = await fetchImpl("https://slack.com/api/" + method, { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(15_000) });
    const body: unknown = await r.json();
    return typeof body === "object" && body !== null ? { body: body as Record<string, unknown>, scopes: r.headers.get("x-oauth-scopes") } : null;
  } catch { return null; }
}

/**
 * Takes what the user pasted: one token or both, in any order. want: the field it was pasted in.
 * Nothing is kept before Slack has accepted it.
 */
export async function connectSlack(pasted: string, env: NodeJS.ProcessEnv = process.env, want?: "user" | "app", fetchImpl: Fetch = fetch, /** The user wants channels too. */ channels = false): Promise<Connected> {
  const tokens = pasted.split(/\s+/).filter(Boolean), kinds = tokens.map(kindOf);
  const no = (problem: Problem, missing?: string[]): Connected => ({ ok: false, problem, ...(missing ? { missing } : {}) });
  if (kinds.includes("bot")) return no("bot");
  if (tokens.length === 0 || kinds.includes("none")) return no("none");
  if (want === "user" && !kinds.includes("user")) return no("wantUser");
  if (want === "app" && !kinds.includes("app")) return no("wantApp");
  const user = tokens[kinds.indexOf("user")], app = tokens[kinds.indexOf("app")];
  let account = slackAccount(env);
  if (user === undefined && account === null) return no("first");
  if (user !== undefined) {
    const r = await ask("auth.test", user, fetchImpl);
    if (r === null) return no("offline");
    const { team_id: team, user_id: id } = r.body;
    if (r.body.ok !== true || typeof team !== "string" || typeof id !== "string") return no("refused");
    const has = r.scopes?.split(",").map((s) => s.trim());
    const missing = has ? [...DIRECT_SCOPES, ...(channels ? CHANNEL_SCOPES : [])].filter((s) => !has.includes(s)) : [];
    if (missing.length > 0) return no("scopes", missing);
    account = { team, user: id, teamName: String(r.body.team ?? ""), name: String(r.body.user ?? ""), ...(has && CHANNEL_SCOPES.every((s) => has.includes(s)) ? { channels: true as const } : {}), print: printOf(user) };
  }
  if (app !== undefined) {
    const r = await ask("apps.connections.open", app, fetchImpl);
    if (r === null) return no("offline");
    if (r.body.ok !== true) return no("refusedApp");
  }
  // The App-Level Token belongs to the app of the account before. It would bring that one's events, and none of this one's.
  const before = lastAccount(env), other = user !== undefined && existsSync(appTokenFile(env)) && (before === null || before.team !== account!.team || before.user !== account!.user);
  if (other) rmSync(appTokenFile(env), { force: true });
  if (user !== undefined) { keep(userTokenFile(env), user + "\n"); keep(accountFile(env), JSON.stringify(account) + "\n"); }
  if (app !== undefined) keep(appTokenFile(env), app + "\n");
  return { ok: true, account: account!, live: existsSync(appTokenFile(env)), ...(other && app === undefined ? { dropped: true as const } : {}) };
}

/** Forgets the tokens here whatever Slack says. revoked: Slack ended the user token too. */
export async function disconnectSlack(env: NodeJS.ProcessEnv = process.env, fetchImpl: Fetch = fetch): Promise<{ revoked: boolean }> {
  let token = "";
  try { token = readFileSync(userTokenFile(env), "utf8").trim(); } catch { /* there is none */ }
  // Gone here first: a slow or failing Slack leaves nothing behind.
  for (const f of [userTokenFile(env), appTokenFile(env), accountFile(env)]) rmSync(f, { force: true });
  const r = token === "" ? null : await ask("auth.revoke", token, fetchImpl);
  return { revoked: r?.body.ok === true && r.body.revoked !== false };
}
