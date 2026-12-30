// Signing in to Telegram from the window of the Mac app, one step at a time: what it means, the api_id in three small
// steps, a QR code that the user scans with their phone, and their two-step password if they have one. No phone number
// and no login code is typed. What comes in goes to Telegram and into the session file, and is in no answer, error or log.
import type { Locale } from "../../i18n.ts";
import type { Step } from "../step.ts";
import { newClient, readSession, telegramSessionPath, writeSession, type SessionFile } from "./gramjs.ts";
import { words } from "./setup.ts";

const texts: Record<Locale, { open: string; form: string; key: string; site: string; page: string; copy: string; bad: string; refused: string; shared: string; scan: string; password: string; label: string; wrong: string; done: string; late: string; line: string; many: (m: number) => string; other: (code: string) => string; about: (name: string) => string }> = {
  en: {
    open: "Step 1 of 3. Sign in to Telegram's website with your phone number. The code arrives in Telegram, not as a text message.", form: "Step 2 of 3. Fill in App title and Short name with anything, but not the word Telegram. Then press Create application. If you have an api_id already, go on.\nIf it only says ERROR, try another network.",
    key: "Step 3 of 3. Copy api_id and api_hash on that page, one after the other. They are filled in here by themselves.", site: "Open the website", page: "Open the form", copy: "Open the page",
    bad: "The api_id is a number, and the api_hash has 32 characters, only 0-9 and a-f.", refused: "Telegram does not know this api_id and api_hash. Copy both again.", shared: "Telegram does not accept this api_id because it is published. Use your own.",
    scan: "On your phone, open Telegram → Settings → Devices → Link Desktop Device and scan this code. Shikigami then has access to your whole account.",
    password: "Your account has two-step verification. Type its password. It goes to Telegram only and is not kept.", label: "Two-step password", wrong: "That is not the password.",
    done: "Telegram is connected. Replies are only drafted at first. Choose whom to cover under Chats", late: "The code was not scanned in time.", line: "Telegram cannot be reached. Check the network, and whether you need a proxy.",
    many: (m) => "Telegram asks you to wait " + m + " min before you try again.", other: (c) => "Telegram did not sign you in (" + c + ").",
    about: (n) => "Connected" + (n && " as " + n) + ". This is a trial: replies are only drafted until you choose to answer for real. Disconnecting stops on-call in Telegram, deletes the sign-in on this Mac and ends it at Telegram.",
  },
  zh: {
    open: "第 1 步，共 3 步。用手机号登录 Telegram 的网站。验证码发在 Telegram 里，不是短信。", form: "第 2 步，共 3 步。App title 和 Short name 随便填，别带 Telegram 这个词，再点 Create application。已经有 api_id 的直接下一步。\n只弹出 ERROR 的话，换个网络再试。",
    key: "第 3 步，共 3 步。在那个页面上把 api_id 和 api_hash 各复制一次，这里会自动填好。", site: "打开网站", page: "打开表格", copy: "打开页面",
    bad: "api_id 是一串数字，api_hash 是 32 位，只有 0-9 和 a-f。", refused: "Telegram 不认这组 api_id 和 api_hash，请重新复制。", shared: "这个 api_id 是网上公开的，Telegram 不接受。请用你自己的。",
    scan: "在手机上打开 Telegram → 设置 → 设备 → 关联桌面设备，扫这个码。扫完后式神就能使用你的整个账号。",
    password: "你的账号开了两步验证，请输入密码。它只发给 Telegram，不保存。", label: "两步验证密码", wrong: "密码不对。",
    done: "已连接 Telegram。先只写草稿，去「对话」里选要接管的人", late: "太久没扫码，已经停下。", line: "连不上 Telegram。请检查网络，看看是不是要开代理。",
    many: (m) => "Telegram 要你等 " + m + " 分钟再试。", other: (c) => "Telegram 没有让你登录（" + c + "）。",
    about: (n) => "已连接" + (n && "，账号是 " + n) + "。这是试用功能，你选「正式代答」之前只写草稿。断开会停止 Telegram 值班，删除这台 Mac 上的登录，并在 Telegram 那边退出。",
  },
  ja: {
    open: "ステップ 1/3。電話番号で Telegram のサイトにログインします。コードは SMS ではなく Telegram に届きます。", form: "ステップ 2/3。App title と Short name を自由に入れ（Telegram という語は使えません）、Create application を押します。api_id がすでにあれば次へ進みます。\nERROR とだけ出るときは、別のネットワークで試してください。",
    key: "ステップ 3/3。そのページで api_id と api_hash を 1 つずつコピーすると、ここに自動で入ります。", site: "サイトを開く", page: "フォームを開く", copy: "ページを開く",
    bad: "api_id は数字、api_hash は 0-9 と a-f だけの 32 文字です。", refused: "Telegram がこの api_id と api_hash を認識しません。もう一度コピーしてください。", shared: "この api_id は公開されているため、Telegram が受け付けません。自分のものを使ってください。",
    scan: "スマホで Telegram →「設定」→「デバイス」→「デスクトップデバイスをリンク」を開き、このコードを読み取ってください。読み取ると、式神はアカウント全体を使えるようになります。",
    password: "このアカウントは 2 段階認証を使っています。パスワードを入力してください。Telegram にだけ送り、保存しません。", label: "2 段階認証のパスワード", wrong: "パスワードが違います。",
    done: "Telegram を接続しました。最初は下書きだけです。「チャット」で任せる相手を選んでください", late: "時間内に読み取られませんでした。", line: "Telegram につながりません。ネットワークと、プロキシが必要かどうかを確認してください。",
    many: (m) => "Telegram から " + m + " 分待つよう求められました。", other: (c) => "Telegram にログインできませんでした（" + c + "）。",
    about: (n) => "接続済み" + (n && "（" + n + "）") + "。試用版です。本番の返信を選ぶまでは下書きだけです。切断すると Telegram の当番を止め、この Mac のログイン情報を削除し、Telegram からもログアウトします。",
  },
  es: {
    open: "Paso 1 de 3. Entra en la web de Telegram con tu número. El código llega a Telegram, no por SMS.", form: "Paso 2 de 3. Pon lo que quieras en App title y Short name, sin la palabra Telegram, y pulsa Create application. Si ya tienes un api_id, sigue.\nSi solo dice ERROR, prueba con otra red.",
    key: "Paso 3 de 3. Copia en esa página api_id y api_hash, uno tras otro. Aquí se rellenan solos.", site: "Abrir la web", page: "Abrir el formulario", copy: "Abrir la página",
    bad: "El api_id es un número y el api_hash tiene 32 caracteres, solo 0-9 y a-f.", refused: "Telegram no reconoce este api_id y api_hash. Cópialos otra vez.", shared: "Telegram no acepta este api_id porque está publicado. Usa el tuyo.",
    scan: "En el móvil, abre Telegram → Ajustes → Dispositivos → Vincular dispositivo de escritorio y escanea este código. Shikigami tendrá entonces acceso a toda tu cuenta.",
    password: "Tu cuenta tiene verificación en dos pasos. Escribe la contraseña. Solo va a Telegram y no se guarda.", label: "Contraseña de dos pasos", wrong: "Esa no es la contraseña.",
    done: "Telegram está conectado. Al principio solo escribe borradores. Elige a quién cubrir en Chats", late: "El código no se escaneó a tiempo.", line: "No se puede llegar a Telegram. Revisa la red y si necesitas un proxy.",
    many: (m) => "Telegram pide esperar " + m + " min antes de volver a probar.", other: (c) => "Telegram no inició la sesión (" + c + ").",
    about: (n) => "Conectado" + (n && " como " + n) + ". Es una prueba: solo escribe borradores hasta que elijas responder de verdad. Al desconectar se detiene la guardia en Telegram, se borra la sesión de este Mac y se cierra en Telegram.",
  },
};
export const telegramAbout = (l: Locale, name = ""): string => texts[l].about(name);

type Client = Awaited<ReturnType<typeof newClient>>;
/** The form, and later what came of it. Whoever is not signed in there is asked to first. */
const PAGE = "https://my.telegram.org/apps";
/** Nobody waits longer than this for a scan or a password. */
const LIMIT = 10 * 60_000;
const CALL = 25_000;
const inTime = <T>(work: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([work, new Promise<never>((_, no) => { timer = setTimeout(() => no(Error("no answer")), CALL); })]).finally(() => clearTimeout(timer));
};
interface Try { tg: Client; apiId: number; apiHash: string; /** What the code says, and when it ends. */ qr: string; until: number; /** Telegram says that it was scanned. */ scanned: boolean; password: boolean; over: ReturnType<typeof setTimeout> }

export class TelegramSignIn {
  private at?: Try;
  /** Counts up with every beginning and end: whoever comes back to another number is too late. */
  private turn = 0;
  constructor(private env: NodeJS.ProcessEnv = process.env, private make: typeof newClient = newClient, private now: () => number = Date.now) {}

  /** done: the session is saved. */
  async step(key: string, field: string | undefined, l: Locale): Promise<Step> {
    const t = texts[l], turn = field === "start" || field === "again" || field === "stop" ? this.end() : this.turn;
    try {
      switch (field) {
        case "start": return { done: false, text: words[l].risk, next: "agree" };
        // Whoever signs in again has an id already.
        case "again": case "agree": { const s = this.saved(); return s ? await this.begin(s.apiId, s.apiHash, turn, l) : field === "again" ? this.form(l) : { done: false, text: t.open, next: "form", link: { url: PAGE, label: t.site } }; }
        case "form": return { done: false, text: t.form, next: "copy", link: { url: PAGE, label: t.page } };
        case "copy": return this.form(l);
        case "key": {
          const [id = "", hash = ""] = key.split("\n").map((x) => x.trim());
          return /^[1-9]\d{0,9}$/.test(id) && /^[0-9a-f]{32}$/i.test(hash) ? await this.begin(Number(id), hash, turn, l) : this.form(l, t.bad);
        }
        case "scan": return this.at ? await this.look(this.at, turn, l) : { done: false, text: t.late, next: "again" };
        case "password": return this.at?.password ? await this.check(this.at, key, turn, l) : { done: false, text: t.late, next: "again" };
      }
      return { done: false, text: "" };
    } catch (error) {
      if (turn === this.turn) this.end();
      const code = codeOf(error);
      if (code === "API_ID_INVALID") return this.form(l, t.refused);
      if (code === "API_ID_PUBLISHED_FLOOD") return this.form(l, t.shared);
      return { done: false, text: this.why(error, l), next: "again" };
    }
  }
  /** Nothing goes on, and nobody stays signed in who was not saved: the phone may have agreed a moment ago. */
  end(saved = false): number {
    const was = this.at;
    this.at = undefined;
    if (was) {
      clearTimeout(was.over);
      void (async () => {
        try { if (!saved) { const { Api } = await import("telegram"); await inTime(was.tg.invoke(new Api.auth.LogOut())); } } catch { /* nobody was signed in */ } finally { await was.tg.destroy().catch(() => {}); }
      })();
    }
    return ++this.turn;
  }

  private saved(): SessionFile | null { const path = telegramSessionPath(this.env); return path === null ? null : readSession(path); }
  private form(l: Locale, wrong?: string): Step {
    return { done: false, text: texts[l].key, next: "key", ask: [{ label: "api_id", like: "[1-9][0-9]{4,9}" }, { label: "api_hash", secret: true, like: "[0-9a-fA-F]{32}" }], link: { url: PAGE, label: texts[l].copy }, ...(wrong ? { wrong } : {}) };
  }
  private why(error: unknown, l: Locale): string {
    const code = codeOf(error), wait = (error as { seconds?: unknown }).seconds;
    return typeof wait === "number" ? texts[l].many(Math.max(1, Math.ceil(wait / 60))) : code === "" ? texts[l].line : texts[l].other(code);
  }
  private async begin(apiId: number, apiHash: string, turn: number, l: Locale): Promise<Step> {
    const tg = await this.make("", apiId, apiHash);
    if (turn !== this.turn) { await tg.destroy().catch(() => {}); return { done: false, text: "" }; }
    const over = setTimeout(() => { if (this.at === at) this.end(); }, LIMIT);
    over.unref?.();
    const at: Try = this.at = { tg, apiId, apiHash, qr: "", until: 0, scanned: false, password: false, over };
    await inTime(tg.connect());
    tg.addEventHandler((u: unknown) => { if ((u as { className?: unknown } | null)?.className === "UpdateLoginToken") at.scanned = true; });
    return this.look(at, turn, l);
  }
  /** The code as it is, a new one when it has run out, or what came of it. */
  private async look(at: Try, turn: number, l: Locale): Promise<Step> {
    if (at.password) return this.ask(l);
    const { Api } = await import("telegram");
    if (at.scanned || this.now() >= at.until) {
      at.scanned = false;
      try {
        let r = await inTime(at.tg.invoke(new Api.auth.ExportLoginToken({ apiId: at.apiId, apiHash: at.apiHash, exceptIds: [] })));
        if (r.className === "auth.LoginTokenMigrateTo") {
          // The account lives in another of Telegram's data centers.
          await inTime((at.tg as unknown as { _switchDC(dc: number): Promise<unknown> })._switchDC(r.dcId));
          r = await inTime(at.tg.invoke(new Api.auth.ImportLoginToken({ token: r.token })));
        }
        if (r.className === "auth.LoginTokenSuccess") return await this.finish(at, turn, l);
        if (r.className !== "auth.LoginToken") throw Error("unexpected");
        at.qr = "tg://login?token=" + r.token.toString("base64url");
        // Asked for anew a little before it ends. Where this Mac's clock is wrong, as often as a code usually lasts.
        const left = r.expires * 1000 - this.now();
        at.until = this.now() + (left > 5_000 && left < 120_000 ? left - 3_000 : 25_000);
      } catch (error) {
        if (codeOf(error) !== "SESSION_PASSWORD_NEEDED") throw error;
        at.password = true;
        return this.ask(l);
      }
    }
    return { done: false, text: texts[l].scan, next: "scan", qr: at.qr };
  }
  private ask(l: Locale, wrong?: string): Step { return { done: false, text: texts[l].password, next: "password", ask: [{ label: texts[l].label, secret: true }], ...(wrong ? { wrong } : {}) }; }
  private async check(at: Try, password: string, turn: number, l: Locale): Promise<Step> {
    const { Api } = await import("telegram"), { computeCheck } = await import("telegram/Password.js");
    try {
      const srp = await computeCheck(await inTime(at.tg.invoke(new Api.account.GetPassword())), password);
      await inTime(at.tg.invoke(new Api.auth.CheckPassword({ password: srp })));
    } catch (error) {
      if (codeOf(error) === "PASSWORD_HASH_INVALID") return this.ask(l, texts[l].wrong);
      // Too many tries: the step stays, and says how long to wait.
      if (typeof (error as { seconds?: unknown }).seconds === "number") return this.ask(l, this.why(error, l));
      throw error;
    }
    return this.finish(at, turn, l);
  }
  private async finish(at: Try, turn: number, l: Locale): Promise<Step> {
    const me = await inTime(at.tg.getMe());
    if (turn !== this.turn) return { done: false, text: "" }; // the window was closed meanwhile
    const name = [me.firstName, me.lastName].filter(Boolean).join(" ") || me.username || "";
    writeSession(telegramSessionPath(this.env, false)!, { apiId: at.apiId, apiHash: at.apiHash, session: at.tg.session.save() as unknown as string, user: me.id.toString(), name });
    this.end(true);
    return { done: true, text: texts[l].done };
  }
}
const codeOf = (error: unknown): string => { const c = (error as { errorMessage?: unknown } | null)?.errorMessage; return typeof c === "string" && /^[A-Z0-9_]{3,60}$/.test(c) ? c : ""; };
