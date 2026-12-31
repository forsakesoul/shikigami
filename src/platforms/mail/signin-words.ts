// What the window that connects a mailbox says. mail-use answers with codes; the words are here.
import type { Locale } from "../../i18n.ts";

const NAMES: Record<string, [zh: string, other: string]> = {
  qq: ["QQ 邮箱", "QQ Mail"], "163": ["163 邮箱", "163 Mail"], "126": ["126 邮箱", "126 Mail"], "139": ["139 邮箱", "139 Mail"], sina: ["新浪邮箱", "Sina Mail"], aliyun: ["阿里邮箱", "Aliyun Mail"],
  gmail: ["Gmail", "Gmail"], icloud: ["iCloud", "iCloud"], yahoo: ["Yahoo", "Yahoo Mail"], yahoojp: ["日本 Yahoo", "Yahoo! JAPAN"], fastmail: ["Fastmail", "Fastmail"],
  exmail: ["腾讯企业邮", "Tencent Exmail"], qiye163: ["网易企业邮", "NetEase business mail"], qiyealiyun: ["阿里企业邮", "Alibaba business mail"], feishu: ["飞书邮箱", "Feishu Mail"], lark: ["Lark 邮箱", "Lark Mail"],
};
/** What a provider is called; empty for one that mail-use has no name for. */
export const providerName = (id: string, l: Locale): string => (Object.hasOwn(NAMES, id) ? NAMES[id]![l === "zh" ? 0 : 1] : "");

export interface MailWords {
  about: string; address: string; see: string; seeing: string; none: string; pick: string; from: { mail: string; profile: string };
  bring: string; bringIt: string; bringing: string; /** It could not be downloaded, or something else went wrong. */ notBrought: string; notInstalled: string;
  /** Instead of bring, where one is there and too old. */
  renew: string; renewIt: string;
  /** mail-use is there and failed, and what it said. */
  broke: (why: string) => string; noWrite: string;
  badAddress: string; had: string; looking: string; microsoft: string; web: string; unknown: string; servers: string; imap: string; smtp: string;
  code: Record<"code" | "app_password" | "password", (label: string) => string>; field: Record<"code" | "app_password" | "password", string>;
  /** Where chrome-use leads the way: what is clicked. */
  walks: (path: string) => string;
  open: (label: string) => string; kept: string; toVault: string; toKeychain: string; vaulted: string; unconfirmed: string; checking: string;
  why: Record<string, string>; same: string; done: (address: string, subject: string) => string; empty: (address: string) => string; plain: string; noSending: string; noted: string;
  /** The note in memory-use: which mailbox, and how it was connected. */
  note: (address: string, provider: string, kind: string) => { title: string; body: string };
  /** What disconnecting one does. */
  cut: { waits: (n: number) => string; pages: string; others: string; code: string; kept: string; still: string };
}
export const mailWords: Record<Locale, MailWords> = {
  zh: {
    about: "写下邮箱地址，服务器和端口式神自己找。微软的邮箱（Outlook、Hotmail、Microsoft 365）现在还接不上。\n「看看有哪些」只读地址和服务器名，来自「邮件」App 和个人资料。", address: "邮箱地址", see: "看看有哪些", seeing: "在看这台 Mac 上有哪些邮箱。系统可能会问一次能不能读「邮件」",
    none: "没有找到别的邮箱，请自己写地址。", pick: "点一个接上，或者自己写地址。", from: { mail: "「邮件」App", profile: "个人资料" },
    bring: "收信发信靠 mail-use，这台 Mac 上还没有。它是开源的，从 github.com/leeguooooo/mail-use 安装。", bringIt: "安装", bringing: "正在安装 mail-use，要一两分钟", notBrought: "没装上。请检查网络，再试一次。", notInstalled: "没装上，请再试一次。还是不行的话，从 github.com/leeguooooo/mail-use 手动安装。", renew: "这台 Mac 上的 mail-use 版本太旧，还不能在这里接邮箱。更新后会接着做。", renewIt: "更新", broke: (why) => "mail-use 出错了" + (why ? "：" + why : "，没有说原因。"), noWrite: "它写不了这个文件夹，重装没有用。请检查文件夹的所有者和权限，改好后再试。",
    badAddress: "这不像一个邮箱地址。", had: "这个邮箱已经接上了。", looking: "在找这个邮箱的服务器", microsoft: "这个邮箱在微软那边。微软不再接受密码登录，现在还接不上。可以换一个邮箱。", web: "这个邮箱只能在网页上授权，现在还接不上。可以换一个邮箱。",
    unknown: "没找到这个邮箱的服务器。在邮箱网页版的 IMAP/SMTP 设置里能看到，公司邮箱可以问管理员。", servers: "服务器", imap: "IMAP 服务器", smtp: "SMTP 服务器",
    code: {
      code: (x) => x + "要用授权码，不是登录密码。打开网页，在设置里开启 IMAP/SMTP，生成一个授权码并复制，这里会自动填好。", app_password: (x) => x + "要用应用专用密码，得先开两步验证。打开网页，生成一个并复制，这里会自动填好。",
      password: (x) => x + "用客户端专用密码；网页里没有这一项的，用登录密码。公司邮箱可能要管理员先开启 IMAP。",
    }, field: { code: "授权码", app_password: "应用专用密码", password: "密码" },
    walks: (path) => "登录以后，式神会在 Chrome 里往下点。验证和生成由你来点。它没动的话，自己点：" + path + "。",
    open: (x) => "打开" + x, kept: "只存进这台 Mac 的钥匙串，不进对话和日志。", toVault: "改存 Bitwarden", toKeychain: "改存钥匙串", vaulted: "存进 Bitwarden，密码库要先解锁。不进对话和日志。", unconfirmed: "这家邮箱还没确认能用，连不上时不是你填错了。", checking: "在登录，读一封最近的信",
    why: {
      needs_app_password: "这里要应用专用密码，不是登录密码。", imap_off: "邮箱还没开启 IMAP。到网页的设置里打开，再试一次。", blocked_for_now: "邮箱服务商说试得太多了，过一会儿再来。",
      refused: "没登录上。服务商没说原因，可能是授权码不对，也可能是 IMAP 没开。", no_such_server: "找不到服务器。", unreachable: "连不上服务器，请检查网络。", unreadable: "能连上，但读不了信。", store: "存不进去。钥匙串或 Bitwarden 可能锁着，解锁后再试。", failed: "没接上，请再试一次。",
    }, same: "这一串刚才没登录上，换一个新的再试。", done: (a, s) => a + " 接上了，最近一封是「" + s + "」", empty: (a) => a + " 接上了，收件箱是空的", plain: "钥匙串写不进去，授权码以明文存进了 mail-use 的设置文件。", noSending: "收信正常，发信没试通。", noted: "memory-use 里记了一条：用哪个邮箱、怎么接的。没有授权码。",
    note: (a, p, k) => ({ title: "邮箱 " + a, body: "式神和 mail-use 用这个邮箱收发邮件。服务商：" + p + "。接法：" + k + "。" }),
    cut: { waits: (n) => "有 " + n + " 件事在等这个邮箱来信，来了也不会再叫醒会话", pages: "AI 看邮件、从邮件里认日程和待办，都不再看这个邮箱", others: "别的 AI 会话也不能再用 mail-use 读它、用它发信", code: "mail-use 里存的授权码会一起删掉，再接要重新填", kept: "邮箱里的信不动", still: "授权码在邮箱网页里还有效，不用了可以去那里删" },
  },
  en: {
    about: "Enter your address and Shikigami finds the servers. Microsoft mailboxes (Outlook, Hotmail, Microsoft 365) cannot be connected yet.\n“See which there are” reads only addresses and server names, from the Mail app and your personal details.", address: "Mail address", see: "See which there are", seeing: "Looking for mailboxes on this Mac. macOS may ask once whether Mail may be read",
    none: "No other mailbox was found. Please enter the address.", pick: "Click one to connect it, or enter an address.", from: { mail: "Mail app", profile: "Personal details" },
    bring: "Mail is read and sent with mail-use, which is missing on this Mac. It is open source and comes from github.com/leeguooooo/mail-use.", bringIt: "Install", bringing: "Installing mail-use, which takes a minute or two", notBrought: "It could not be installed. Check the network and try again.", notInstalled: "It could not be installed. Try again, or install it yourself from github.com/leeguooooo/mail-use.", renew: "The mail-use on this Mac is too old to connect a mailbox from here. Once it is updated, this goes on.", renewIt: "Update", broke: (why) => "mail-use failed" + (why ? ": " + why : " and gave no reason."), noWrite: "It may not write to that folder, and installing it again does not help. Check who owns the folder and its permissions, then try again.",
    badAddress: "This does not look like a mail address.", had: "This mailbox is connected already.", looking: "Looking for the servers of this address", microsoft: "This mailbox is at Microsoft, which no longer accepts passwords, so it cannot be connected yet. You can use another one.", web: "This mailbox only allows signing in on the web, so it cannot be connected yet. You can use another one.",
    unknown: "The servers of this address were not found. The IMAP/SMTP settings on the mailbox's website name them, or ask your administrator.", servers: "Servers", imap: "IMAP server", smtp: "SMTP server",
    code: {
      code: (x) => x + " needs an authorization code, not your password. Open the page, turn on IMAP/SMTP in its settings, create a code and copy it. It is filled in here by itself.", app_password: (x) => x + " needs an app password, for which two-step verification has to be on. Open the page, create one and copy it. It is filled in here by itself.",
      password: (x) => x + ": use an app or client password if its website offers one, else your usual password. At work an administrator may have to allow IMAP first.",
    }, field: { code: "Authorization code", app_password: "App password", password: "Password" },
    walks: (path) => "Once you have signed in, Shikigami clicks on from there in Chrome. Confirming and creating the code is yours. If nothing moves, click " + path + ".",
    open: (x) => "Open " + x, kept: "It is kept only in this Mac's keychain, never in chats or logs.", toVault: "Keep it in Bitwarden", toKeychain: "Keep it in the keychain", vaulted: "It is kept in Bitwarden, which has to be unlocked, never in chats or logs.", unconfirmed: "This provider is not confirmed to work yet. If it cannot be reached, it is not your mistake.", checking: "Signing in and reading the newest mail",
    why: {
      needs_app_password: "This needs an app password, not your usual one.", imap_off: "IMAP is off for this mailbox. Turn it on in the settings on the web and try again.", blocked_for_now: "The provider says there were too many tries. Please wait a while.",
      refused: "Signing in did not work. The provider gives no reason: the code may be wrong, or IMAP may be off.", no_such_server: "The server was not found.", unreachable: "The server cannot be reached. Check the network.", unreadable: "The server answers, but mail cannot be read.", store: "It could not be stored. The keychain or Bitwarden may be locked: unlock it and try again.", failed: "It could not be connected. Please try again.",
    }, same: "This one was refused just now. Please use a new one.", done: (a, s) => a + " is connected. Newest mail: “" + s + "”", empty: (a) => a + " is connected. The inbox is empty", plain: "The keychain did not take the code, so it is in mail-use's settings file as plain text.", noSending: "Receiving works, sending did not in the test.", noted: "memory-use has a note of which mailbox this is and how it was connected, without the code.",
    note: (a, p, k) => ({ title: "Mailbox " + a, body: "Shikigami and mail-use read and send mail with this mailbox. Provider: " + p + ". Connected with: " + k + "." }),
    cut: { waits: (n) => n + (n === 1 ? " session waits" : " sessions wait") + " for mail there and will not be woken any more", pages: "Going through mail with AI, and finding dates and to-dos in mail, leave this mailbox out", others: "Other AI sessions can no longer read it or send from it with mail-use", code: "The code kept for mail-use is deleted. Connecting again needs it anew", kept: "The mails in the mailbox stay as they are", still: "The code stays valid at the provider. You can delete it on their website" },
  },
  ja: {
    about: "メールアドレスを入力すると、サーバーは式神が探します。Microsoft のメール（Outlook、Hotmail、Microsoft 365）はまだ接続できません。\n「候補を見る」で読むのは、「メール」アプリと個人情報にあるアドレスとサーバー名だけです。", address: "メールアドレス", see: "候補を見る", seeing: "この Mac にあるメールを探しています。「メール」を読んでよいか一度聞かれることがあります",
    none: "ほかのメールは見つかりませんでした。アドレスを入力してください。", pick: "クリックして接続するか、アドレスを入力してください。", from: { mail: "「メール」アプリ", profile: "個人情報" },
    bring: "メールの送受信には mail-use を使います。この Mac にはまだ入っていません。オープンソースで、github.com/leeguooooo/mail-use から入れます。", bringIt: "インストール", bringing: "mail-use を入れています。1、2 分かかります", notBrought: "インストールできませんでした。ネットワークを確認して、もう一度お試しください。", notInstalled: "インストールできませんでした。もう一度試すか、github.com/leeguooooo/mail-use から入れてください。", renew: "この Mac の mail-use は古く、ここからメールを接続できません。更新すると続きから進みます。", renewIt: "更新", broke: (why) => "mail-use でエラーが起きました" + (why ? "：" + why : "。理由は示されていません。"), noWrite: "そのフォルダに書き込めません。入れ直しても直りません。フォルダの所有者と権限を確認してから、もう一度お試しください。",
    badAddress: "メールアドレスではないようです。", had: "このメールは接続済みです。", looking: "サーバーを探しています", microsoft: "このメールは Microsoft のものです。パスワードでのログインが廃止されたため、まだ接続できません。別のメールをお使いください。", web: "このメールはウェブでの認証しか使えないため、まだ接続できません。別のメールをお使いください。",
    unknown: "サーバーが見つかりませんでした。ウェブ版の IMAP/SMTP 設定で確認するか、会社のメールは管理者に聞いてください。", servers: "サーバー", imap: "IMAP サーバー", smtp: "SMTP サーバー",
    code: {
      code: (x) => x + " にはログイン用パスワードではなく認証コードが必要です。ページを開き、設定で IMAP/SMTP を有効にして、コードを作ってコピーすると、ここに自動で入ります。", app_password: (x) => x + " にはアプリ用パスワードが必要です。先に 2 段階認証を有効にしてください。ページで作ってコピーすると、ここに自動で入ります。",
      password: (x) => x + "：ウェブ版でアプリ用のパスワードを作れる場合はそれを、なければログイン用パスワードを使います。会社のメールは管理者が IMAP を許可する必要がある場合があります。",
    }, field: { code: "認証コード", app_password: "アプリ用パスワード", password: "パスワード" },
    walks: (path) => "ログインすると、式神が Chrome で先へ進めます。確認とコードの作成はご自身で行ってください。動かないときは " + path + " の順にクリックしてください。",
    open: (x) => x + " を開く", kept: "この Mac のキーチェーンだけに保存し、会話やログには残しません。", toVault: "Bitwarden に保存", toKeychain: "キーチェーンに保存", vaulted: "Bitwarden に保存します。先にロックを解除してください。会話やログには残しません。", unconfirmed: "このメールはまだ動作を確認できていません。つながらなくても入力の誤りとは限りません。", checking: "ログインして、最新のメールを 1 通読んでいます",
    why: {
      needs_app_password: "ログイン用ではなく、アプリ用パスワードが必要です。", imap_off: "IMAP が無効です。ウェブの設定で有効にして、もう一度お試しください。", blocked_for_now: "試行回数が多すぎると言われました。しばらく待ってください。",
      refused: "ログインできませんでした。理由は示されていません。コードが違うか、IMAP が無効の可能性があります。", no_such_server: "サーバーが見つかりません。", unreachable: "サーバーに接続できません。ネットワークを確認してください。", unreadable: "接続はできましたが、メールを読めません。", store: "保存できませんでした。キーチェーンか Bitwarden のロックを解除して、もう一度お試しください。", failed: "接続できませんでした。もう一度お試しください。",
    }, same: "これは先ほど拒否されました。新しいものを使ってください。", done: (a, s) => a + " を接続しました。最新のメール：「" + s + "」", empty: (a) => a + " を接続しました。受信箱は空です", plain: "キーチェーンに保存できず、mail-use の設定ファイルに平文で保存しました。", noSending: "受信はできますが、送信のテストは失敗しました。", noted: "どのメールをどう接続したかを memory-use に記録しました。コードは含みません。",
    note: (a, p, k) => ({ title: "メール " + a, body: "式神と mail-use がこのメールで送受信します。提供元：" + p + "。接続方法：" + k + "。" }),
    cut: { waits: (n) => "このメールへの返信を待っている用件が " + n + " 件あります。届いてもセッションは再開しません", pages: "AI によるメールの確認と、メールからの予定・ToDo の検出は、このメールを対象外にします", others: "ほかの AI セッションも mail-use でこのメールを読んだり送ったりできなくなります", code: "mail-use 用に保存したコードも削除します。再接続には入力し直しが必要です", kept: "メールボックスの中のメールはそのままです", still: "コードは提供元ではまだ有効です。不要ならウェブで削除してください" },
  },
  es: {
    about: "Escribe tu dirección y Shikigami busca los servidores. Los buzones de Microsoft (Outlook, Hotmail, Microsoft 365) aún no se pueden conectar.\n«Ver cuáles hay» lee solo direcciones y nombres de servidor, de la app Mail y de tus datos personales.", address: "Dirección de correo", see: "Ver cuáles hay", seeing: "Buscando buzones en este Mac. macOS puede preguntar una vez si se puede leer Mail",
    none: "No se encontró ningún otro buzón. Escribe la dirección.", pick: "Haz clic en uno para conectarlo o escribe una dirección.", from: { mail: "App Mail", profile: "Datos personales" },
    bring: "El correo se lee y se envía con mail-use, que falta en este Mac. Es de código abierto y viene de github.com/leeguooooo/mail-use.", bringIt: "Instalar", bringing: "Instalando mail-use; tarda uno o dos minutos", notBrought: "No se pudo instalar. Revisa la red e inténtalo de nuevo.", notInstalled: "No se pudo instalar. Inténtalo de nuevo o instálalo desde github.com/leeguooooo/mail-use.", renew: "El mail-use de este Mac es demasiado antiguo para conectar un buzón desde aquí. Al actualizarlo, esto continúa.", renewIt: "Actualizar", broke: (why) => "mail-use falló" + (why ? ": " + why : " y no dijo por qué."), noWrite: "No puede escribir en esa carpeta, y reinstalarlo no ayuda. Revisa de quién es la carpeta y sus permisos e inténtalo de nuevo.",
    badAddress: "Esto no parece una dirección de correo.", had: "Este buzón ya está conectado.", looking: "Buscando los servidores de esta dirección", microsoft: "Este buzón es de Microsoft, que ya no acepta contraseñas, así que aún no se puede conectar. Puedes usar otro.", web: "Este buzón solo permite autorizar en la web, así que aún no se puede conectar. Puedes usar otro.",
    unknown: "No se encontraron los servidores. Aparecen en los ajustes IMAP/SMTP de la web del buzón, o pregunta al administrador.", servers: "Servidores", imap: "Servidor IMAP", smtp: "Servidor SMTP",
    code: {
      code: (x) => x + " pide un código de autorización, no tu contraseña. Abre la página, activa IMAP/SMTP en los ajustes, crea un código y cópialo. Aquí se rellena solo.", app_password: (x) => x + " pide una contraseña de aplicación, para la que hace falta la verificación en dos pasos. Abre la página, crea una y cópiala. Aquí se rellena sola.",
      password: (x) => x + ": usa una contraseña de aplicación si la web la ofrece; si no, la habitual. En el trabajo, el administrador quizá deba permitir IMAP antes.",
    }, field: { code: "Código de autorización", app_password: "Contraseña de aplicación", password: "Contraseña" },
    walks: (path) => "Cuando hayas iniciado sesión, Shikigami sigue haciendo clic en Chrome. Confirmar y crear el código te toca a ti. Si no se mueve, haz clic en " + path + ".",
    open: (x) => "Abrir " + x, kept: "Se guarda solo en el llavero de este Mac, nunca en chats ni registros.", toVault: "Guardar en Bitwarden", toKeychain: "Guardar en el llavero", vaulted: "Se guarda en Bitwarden, que debe estar desbloqueado, nunca en chats ni registros.", unconfirmed: "Aún no está confirmado que este proveedor funcione. Si no conecta, no es un error tuyo.", checking: "Iniciando sesión y leyendo el correo más reciente",
    why: {
      needs_app_password: "Hace falta una contraseña de aplicación, no la habitual.", imap_off: "IMAP está desactivado. Actívalo en los ajustes de la web e inténtalo de nuevo.", blocked_for_now: "El proveedor dice que hubo demasiados intentos. Espera un rato.",
      refused: "No se pudo iniciar sesión. El proveedor no dice por qué: el código puede estar mal o IMAP desactivado.", no_such_server: "No se encontró el servidor.", unreachable: "No se puede conectar con el servidor. Revisa la red.", unreadable: "El servidor responde, pero no se puede leer el correo.", store: "No se pudo guardar. Quizá el llavero o Bitwarden estén bloqueados: desbloquéalos e inténtalo de nuevo.", failed: "No se pudo conectar. Inténtalo de nuevo.",
    }, same: "Este se acaba de rechazar. Usa uno nuevo.", done: (a, s) => a + " está conectado. Último correo: «" + s + "»", empty: (a) => a + " está conectado. La bandeja está vacía", plain: "El llavero no aceptó el código, así que está como texto en el archivo de ajustes de mail-use.", noSending: "Se recibe bien, pero la prueba de envío falló.", noted: "memory-use tiene una nota de qué buzón es y cómo se conectó, sin el código.",
    note: (a, p, k) => ({ title: "Buzón " + a, body: "Shikigami y mail-use leen y envían correo con este buzón. Proveedor: " + p + ". Conectado con: " + k + "." }),
    cut: { waits: (n) => "Hay " + n + (n === 1 ? " asunto que espera" : " asuntos que esperan") + " correo ahí y ya no se reactivará la sesión", pages: "La revisión del correo con IA y la búsqueda de fechas y tareas dejan fuera este buzón", others: "Otras sesiones de IA ya no podrán leerlo ni enviar desde él con mail-use", code: "Se borra el código guardado para mail-use. Para volver a conectar habrá que ponerlo de nuevo", kept: "Los correos del buzón no cambian", still: "El código sigue siendo válido en el proveedor. Puedes borrarlo en su web" },
  },
};
