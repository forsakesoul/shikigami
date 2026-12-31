// Leads the user to the page where a mailbox makes its code, in their own Chrome through chrome-use. Signing in, what the
// provider wants to have confirmed and the making of the code are theirs: the last click here only opens that page, and
// nothing is read from it, as the code is shown there.
import { answer, chromeUsePath, inner, isObject, ownChromeRunner } from "../chrome.ts";
import type { CliRun } from "../types.ts";

/** What is clicked one after the other, each under the names it has in the languages of the site. Gmail's address leads there by itself. */
const NETEASE = [["设置"], ["POP3/SMTP/IMAP"]];
const PATHS: Record<string, string[][]> = {
  qq: [["设置"], ["账号与安全"], ["安全设置"]], "163": NETEASE, "126": NETEASE,
  icloud: [["登录与安全", "Sign-In and Security", "サインインとセキュリティ", "Inicio de sesión y seguridad"], ["App 专用密码", "App-Specific Passwords", "アプリ用パスワード", "Contraseñas específicas de apps"]],
};
export const pathOf = (provider: string): string[][] => (Object.hasOwn(PATHS, provider) ? PATHS[provider]! : []);

const SESSION = "shikigami-mail", LASTS_MS = 5 * 60_000;
/** True once the page is open; the clicks follow while the user signs in. False where chrome-use reaches no Chrome user, or more than one: which one it is to be is not guessed. */
export async function walk(chrome: CliRun, url: string, path: string[][], stop: AbortSignal, wait: (ms: number) => Promise<void> = (ms) => Bun.sleep(ms), now: () => number = Date.now): Promise<boolean> {
  const list = inner(answer(await chrome(["browsers", "--json"])).data, "browsers");
  const users = Array.isArray(list) ? list.filter(isObject).filter((b) => b.connected === true && typeof b.dir === "string" && String(b.root).endsWith("/Google/Chrome")) : [];
  if (users.length !== 1 || stop.aborted) return false;
  const run = async (...args: string[]) => answer(await chrome(["--session", SESSION, "--json", ...args])).success === true;
  if (!(await run("--browser", String(users[0]!.dir), "open", url))) { await run("done"); return false; }
  await run("bringToFront");
  void (async () => {
    const until = now() + LASTS_MS;
    try {
      for (const names of path) {
        for (let clicked = false; !clicked;) {
          if (stop.aborted || now() > until) return;
          if (await run("wait", "--fn", JSON.stringify(names) + ".some((x) => document.body.innerText.includes(x))", "--timeout", "10000"))
            for (const name of names) if (!stop.aborted && (clicked = await run("find", "text", name, "click", "--exact"))) break;
          if (!clicked) await wait(3000);
        }
      }
    } finally { await run("done", "--keep"); } // the page stays, it is the user's now
  })().catch(() => { /* they click the rest themselves */ });
  return true;
}
export function walker(env: NodeJS.ProcessEnv): ((url: string, path: string[][], stop: AbortSignal) => Promise<boolean>) | null {
  const bin = chromeUsePath(env, "OCS_CHROME_USE_CLI");
  return bin === null ? null : (url, path, stop) => walk(ownChromeRunner(bin, env), url, path, stop);
}
