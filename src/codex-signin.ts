// Signing in to Codex on Windows, where its login cannot be shared without developer mode (ownHome in confined.ts). Asked for
// when on-call is set up and no other AI is ready: right in the user's terminal, else in a window of its own.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { canLink, choiceOf, findAis, placeOf, programOf } from "./ai.ts";
import { ownHome } from "./confined.ts";
import type { Locale } from "./i18n.ts";
import { openTab, quote } from "./sessions/windows.ts";

const TEXT: Record<Locale, { here: string; window: string; later: string }> = {
  en: { here: "Codex can write the drafts. Sign in to it once more, for Shikigami alone. Your own sign-in stays as it is.", window: "A window to sign in to Codex was opened, for Shikigami alone. Your own sign-in stays as it is. If there is no window, paste this into PowerShell:", later: "Not signed in to Codex, so nothing is drafted yet. To do it later, paste this into PowerShell:" },
  zh: { here: "可以用 Codex 写稿。单独给式神登录一次就行，你原来的登录不变。", window: "已经打开 Codex 的登录窗口，单独给式神登录一次就行，你原来的登录不变。没看到窗口，就把这行粘贴到 PowerShell：", later: "Codex 还没登录，暂时不会写稿。想登录时，把这行粘贴到 PowerShell：" },
  ja: { here: "下書きは Codex で作成できます。式神専用にもう一度ログインしてください。元のログインはそのままです。", window: "Codex のログイン画面を開きました。式神専用のログインで、元のログインはそのままです。開いていない場合は、この行を PowerShell に貼り付けてください:", later: "Codex にログインしていないため、まだ下書きは作成されません。後でログインするには、この行を PowerShell に貼り付けてください:" },
  es: { here: "Codex puede escribir los borradores. Inicia sesión otra vez, solo para Shikigami. La tuya no cambia.", window: "Se abrió una ventana para iniciar sesión en Codex, solo para Shikigami. La tuya no cambia. Si no la ves, pega esto en PowerShell:", later: "Codex no tiene la sesión iniciada, así que aún no se escribe nada. Para hacerlo después, pega esto en PowerShell:" },
};

/** What PowerShell runs to sign in. home: a folder of Codex other than the user's. */
export const signInLine = (bin: string, home?: string): string => (home === undefined ? "" : "$env:CODEX_HOME=" + quote(home) + "; ") + "& " + quote(bin) + " login" + (home === undefined ? "" : "; Remove-Item Env:CODEX_HOME");

type Deps = { here: (bin: string, env: NodeJS.ProcessEnv) => boolean; open: typeof openTab; say: (line: string) => void };
const system: Deps = { here: (bin, env) => spawnSync(bin, ["login"], { env, stdio: "inherit" }).status === 0, open: openTab, say: console.log };
/** person: somebody sits at this terminal. */
export function offerCodex(l: Locale, person: boolean, env: NodeJS.ProcessEnv = process.env, deps = system): void {
  if (choiceOf(env)) return;
  const ais = findAis(env), codex = ais.find((x) => x.id === "codex"), bin = programOf("codex", env), t = TEXT[l];
  if (ais.some((x) => x.ready) || bin === null || (codex?.why !== "signin" && codex?.why !== "keychain")) return;
  // Signed in the usual way it would be out of reach again.
  const home = canLink(env) ? undefined : ownHome(env), line = signInLine(bin, home);
  if (person) {
    deps.say(t.here);
    if (!deps.here(bin, { ...env, ...(home === undefined ? {} : { CODEX_HOME: home }) })) deps.say(t.later + "\n" + line);
    return;
  }
  const file = join(placeOf(env), "codex-login.ps1");
  deps.say((deps.open(file, "Remove-Item -LiteralPath " + quote(file) + "\r\n" + line + "\r\n") === null ? t.later : t.window) + "\n" + line);
}
