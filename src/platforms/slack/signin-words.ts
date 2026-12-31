// What the steps of connecting Slack say (signin.ts).
import type { Locale } from "../../i18n.ts";
import type { Lacks } from "./official.ts";

export type Why = "time" | "code" | "org" | "full" | "denied" | "admin" | /** Slack is there, and does not talk to this version of its program. */ "old" | /** Its program failed. */ "broke" | "offline" | "slack" | "late" | "ended";
interface Words {
  about: string; wide: string; byHand: string; fetching: string; making: string; send: string; copy: string; code: string; badCode: string; done: string;
  waiting(days: number): string; look: string; cancel: string; create: string; createIt: string; copyUser: string; copyApp: string; appsPage: string; skip: string;
  on(live: boolean, channels: boolean): string; more: string; faster: string; row: string; why: Record<Why, string>; lacks: Record<Lacks, string>;
}
export const signInWords: Record<Locale, Words> = {
  en: {
    about: "Shikigami signs in to your Slack and makes an app there that only you use.\n\nIt can read your direct chats and the list of members, and write in your name. At first replies are only drafted. They are sent once you choose to answer for real.\n\nThe sign-in is used to make the app and then ended.",
    wide: "Shikigami signs in again and gives the app one more permission: it can then read every channel you are in. Slack has nothing smaller. You still choose the channels one by one, and only messages that mention you are answered.",
    byHand: "Connect by hand", fetching: "Getting Slack's sign-in program ready. The first time takes a minute …", making: "Connecting …",
    send: "1. Press the button. A command is copied and Slack opens.\n2. Paste it into any chat in Slack, also the one with yourself, and send it. Nobody else sees it.\n3. Choose Confirm, then copy the code that Slack shows.",
    copy: "Copy the command and open Slack", code: "Code from Slack", badCode: "That is not the code. It is short, with letters and digits only.", done: "Slack is connected. Replies are only drafted at first. Choose whom to cover under Chats",
    waiting: (d) => "Your workspace wants an admin to approve the app. The request is sent. Once it is approved, Shikigami goes on by itself; you can close this window.\n\nUntil then the sign-in is kept on this computer, for " + d + (d === 1 ? " more day" : " more days") + " at most.", look: "Check now", cancel: "Withdraw the request",
    create: "Slack opens with everything filled in. Choose your workspace, press Create, and then Install to Workspace.", createIt: "Open Slack's page", copyUser: "On the page of the app, choose OAuth & Permissions and copy the User OAuth Token. It starts with xoxp-", copyApp: "Slack is connected. For new messages at once, choose Basic Information, make a token under App-Level Tokens with connections:write and copy it. It starts with xapp-", appsPage: "Open my Slack apps", skip: "Not now",
    on: (live, ch) => (live ? "New messages arrive at once." : "New messages are looked for about every ten seconds.") + (ch ? " Channels can be covered too, where somebody mentions you." : " Direct chats only for now.") + "\n\nDisconnecting stops on-call in Slack and deletes the tokens on this computer. The app itself is yours to delete at api.slack.com/apps.", more: "Add channels …", faster: "Get messages at once …", row: "Waiting for an admin of your workspace to approve the app",
    why: {
      time: "That took too long, so it was stopped.", code: "Slack did not accept the code. Each command works once: start over for a new one.", org: "This Slack belongs to an organization with several workspaces. Connect by hand there.", full: "A free workspace has room for 10 apps, and yours is full. Remove one in Slack and try again.",
      denied: "An admin has declined the app.", admin: "An admin has to approve the app, but the request could not be sent.", broke: "Slack's sign-in program did not get going. Try again, or connect by hand.", old: "Shikigami brings a sign-in program that Slack no longer accepts. Update Shikigami, or connect by hand.", offline: "Slack cannot be reached. Check the network and try again.", slack: "Slack did not let the app be made.", late: "No admin approved the app within 7 days, so the request was withdrawn.", ended: "Slack has ended the sign-in while the request was waiting. Start over.",
    },
    lacks: { system: "There is no sign-in program of Slack for this computer. Connect by hand.", download: "Slack's sign-in program could not be downloaded. Check the network and try again.", gone: "Shikigami brings a sign-in program that Slack no longer accepts. Update Shikigami, or connect by hand.", checksum: "The downloaded file is not the one Slack published, so it was deleted.", broken: "The downloaded sign-in program cannot be unpacked on this computer." },
  },
  zh: {
    about: "式神会登录你的 Slack，在里面建一个只有你用的应用。\n\n它能读你的私聊和成员名单，能以你的名义发消息。刚连上只写草稿，你选了「正式代答」才会发出去。\n\n这次登录只用来建应用，连好就退出。",
    wide: "式神会再登录一次，给应用多加一项权限：它就能读你所在的全部频道，Slack 没有更小的权限。接管哪些频道仍由你逐个选，只回 @ 你的消息。",
    byHand: "手动连接", fetching: "正在准备 Slack 官方的登录程序，第一次要一分钟左右……", making: "正在连接……",
    send: "1. 按下面的按钮，会复制一条命令并打开 Slack。\n2. 在 Slack 里随便找个聊天（和自己的也行），粘贴并发送。别人看不到。\n3. 点「Confirm」，再复制 Slack 显示的验证码。",
    copy: "复制命令并打开 Slack", code: "Slack 给的验证码", badCode: "这不是验证码。验证码很短，只有字母和数字。", done: "已连接 Slack。先只写草稿，去「对话」里选要接管的人",
    waiting: (d) => "你的工作区要管理员批准这个应用，申请已经提交。批准后式神会自动接着连，这个窗口可以关掉。\n\n等的时候登录会留在这台电脑上，最多再留 " + d + " 天。", look: "现在查一下", cancel: "撤回申请",
    create: "会打开 Slack 的页面，内容都填好了。选你的工作区，点 Create，再点 Install to Workspace。", createIt: "打开 Slack 的页面", copyUser: "在应用页面选 OAuth & Permissions，复制 User OAuth Token，以 xoxp- 开头", copyApp: "已经连上了。想即时收到新消息，再选 Basic Information，在 App-Level Tokens 里生成一个，权限选 connections:write，然后复制，以 xapp- 开头", appsPage: "打开我的 Slack 应用", skip: "先不用",
    on: (live, ch) => (live ? "新消息即时收到。" : "新消息大约每十秒看一次。") + (ch ? "频道里 @ 你的也能接。" : "现在只接私聊。") + "\n\n断开会停止 Slack 值班，并删除这台电脑上的 token。Slack 里的应用要你自己到 api.slack.com/apps 删。", more: "加上频道…", faster: "改成即时收消息…", row: "在等你工作区的管理员批准这个应用",
    why: {
      time: "等得太久，已经停下。", code: "Slack 不认这个验证码。每条命令只能用一次，再来一次会给新的。", org: "这个 Slack 属于有多个工作区的组织，请用手动连接。", full: "免费工作区最多装 10 个应用，你的已经满了。在 Slack 里删掉一个再试。",
      denied: "管理员没有批准这个应用。", admin: "这个应用要管理员批准，但申请没有提交成功。", broke: "Slack 的登录程序没有跑起来。再试一次，或者用手动连接。", old: "式神带的 Slack 登录程序版本太旧，Slack 不再接受。请更新式神，或者用手动连接。", offline: "连不上 Slack，检查网络后再试。", slack: "Slack 没有让应用建成。", late: "7 天内没有管理员批准，申请已撤回。", ended: "等批准的时候 Slack 结束了这次登录，请重新开始。",
    },
    lacks: { system: "Slack 没有给这种电脑提供登录程序，请用手动连接。", download: "Slack 的登录程序没有下载成功，检查网络后再试。", gone: "式神带的 Slack 登录程序版本太旧，Slack 不再接受。请更新式神，或者用手动连接。", checksum: "下载到的文件和 Slack 发布的不一致，已删除。", broken: "下载到的登录程序在这台电脑上解不开。" },
  },
  ja: {
    about: "Shikigami があなたの Slack にログインし、あなただけが使うアプリを作ります。\n\nアプリは個人チャットとメンバー一覧を読み、あなたの名前で送信できます。最初は下書きだけで、本番の返信を選ぶまで送信しません。\n\nこのログインはアプリを作るためだけに使い、終わるとログアウトします。",
    wide: "もう一度ログインして、アプリに権限を 1 つ追加します。参加中の全チャンネルを読めるようになります。Slack にこれより狭い権限はありません。対応するチャンネルは 1 つずつ選び、返信するのは自分がメンションされたものだけです。",
    byHand: "手動で接続", fetching: "Slack 公式のログイン用プログラムを準備しています。初回は 1 分ほどかかります…", making: "接続しています…",
    send: "1. 下のボタンを押すと、コマンドがコピーされ Slack が開きます。\n2. Slack のどのチャットでも（自分宛てでも）貼り付けて送信します。ほかの人には見えません。\n3. 「Confirm」を押し、表示されたコードをコピーします。",
    copy: "コマンドをコピーして Slack を開く", code: "Slack のコード", badCode: "これはコードではありません。コードは短く、英数字だけです。", done: "Slack を接続しました。最初は下書きだけです。「チャット」で任せる相手を選んでください",
    waiting: (d) => "このワークスペースでは管理者の承認が必要です。申請は送信済みです。承認されると自動で続きを行うので、このウィンドウは閉じてかまいません。\n\nそれまでログイン情報をこのコンピューターに残します。あと最大 " + d + " 日です。", look: "今すぐ確認", cancel: "申請を取り消す",
    create: "入力済みの Slack のページが開きます。ワークスペースを選んで Create、続けて Install to Workspace を押してください。", createIt: "Slack のページを開く", copyUser: "アプリのページで OAuth & Permissions を選び、User OAuth Token をコピーしてください。xoxp- で始まります", copyApp: "接続しました。新着をすぐ受け取るには、Basic Information の App-Level Tokens で connections:write のトークンを作り、コピーしてください。xapp- で始まります", appsPage: "自分の Slack アプリを開く", skip: "今はしない",
    on: (live, ch) => (live ? "新着はすぐ届きます。" : "新着は約 10 秒ごとに確認します。") + (ch ? "チャンネルでのメンションにも対応できます。" : "今は個人チャットだけです。") + "\n\n切断すると Slack の当番を止め、このコンピューターのトークンを削除します。Slack 側のアプリは api.slack.com/apps でご自身で削除してください。", more: "チャンネルを追加…", faster: "新着をすぐ受け取る…", row: "ワークスペースの管理者の承認を待っています",
    why: {
      time: "時間がかかりすぎたため、停止しました。", code: "Slack がこのコードを受け付けませんでした。コマンドは一度しか使えません。やり直すと新しいものが出ます。", org: "この Slack は複数のワークスペースを持つ組織のものです。手動で接続してください。", full: "無料のワークスペースに入れられるアプリは 10 個までで、すでにいっぱいです。Slack で 1 つ削除してからやり直してください。",
      denied: "管理者がこのアプリを承認しませんでした。", admin: "管理者の承認が必要ですが、申請を送信できませんでした。", broke: "Slack のログインプログラムが動きませんでした。もう一度試すか、手動で接続してください。", old: "Shikigami が使う Slack のログインプログラムが古く、Slack に受け付けられません。Shikigami を更新するか、手動で接続してください。", offline: "Slack に接続できません。ネットワークを確認してもう一度試してください。", slack: "Slack でアプリを作成できませんでした。", late: "7 日以内に承認されなかったため、申請を取り消しました。", ended: "承認を待つ間に Slack がログインを終了しました。最初からやり直してください。",
    },
    lacks: { system: "このコンピューター用の Slack のログインプログラムはありません。手動で接続してください。", download: "Slack のログインプログラムをダウンロードできませんでした。ネットワークを確認してください。", gone: "Shikigami が使う Slack のログインプログラムが古く、Slack に受け付けられません。Shikigami を更新するか、手動で接続してください。", checksum: "ダウンロードしたファイルが Slack の公開したものと異なるため、削除しました。", broken: "ダウンロードしたログインプログラムを、このコンピューターで展開できません。" },
  },
  es: {
    about: "Shikigami inicia sesión en tu Slack y crea allí una app que solo usas tú.\n\nPuede leer tus chats directos y la lista de miembros, y escribir en tu nombre. Al principio solo escribe borradores; no envía nada hasta que elijas responder de verdad.\n\nLa sesión sirve solo para crear la app y después se cierra.",
    wide: "Shikigami inicia sesión otra vez y da a la app un permiso más: podrá leer todos los canales en los que estás. Slack no tiene uno menor. Los canales los sigues eligiendo uno a uno, y solo se responde a los mensajes que te mencionan.",
    byHand: "Conectar a mano", fetching: "Preparando el programa de inicio de sesión de Slack. La primera vez tarda un minuto…", making: "Conectando…",
    send: "1. Pulsa el botón. Se copia un comando y se abre Slack.\n2. Pégalo en cualquier chat de Slack, también en el tuyo propio, y envíalo. Nadie más lo ve.\n3. Elige Confirm y copia el código que muestra Slack.",
    copy: "Copiar el comando y abrir Slack", code: "Código de Slack", badCode: "Eso no es el código. Es corto y solo tiene letras y números.", done: "Slack está conectado. Al principio solo escribe borradores. Elige a quién cubrir en Chats",
    waiting: (d) => "Tu espacio de trabajo exige que un administrador apruebe la app. La solicitud está enviada. Cuando la aprueben, Shikigami sigue solo; puedes cerrar esta ventana.\n\nHasta entonces la sesión se guarda en este ordenador, como máximo " + d + (d === 1 ? " día más." : " días más."), look: "Comprobar ahora", cancel: "Retirar la solicitud",
    create: "Se abre Slack con todo rellenado. Elige tu espacio de trabajo, pulsa Create y luego Install to Workspace.", createIt: "Abrir la página de Slack", copyUser: "En la página de la app, elige OAuth & Permissions y copia el User OAuth Token. Empieza por xoxp-", copyApp: "Slack está conectado. Para recibir los mensajes al instante, elige Basic Information, crea un token en App-Level Tokens con connections:write y cópialo. Empieza por xapp-", appsPage: "Abrir mis apps de Slack", skip: "Ahora no",
    on: (live, ch) => (live ? "Los mensajes llegan al instante." : "Los mensajes se buscan cada diez segundos más o menos.") + (ch ? " También puede cubrir canales, cuando alguien te menciona." : " Por ahora solo chats directos.") + "\n\nAl desconectar se detiene la guardia en Slack y se borran los tokens de este ordenador. La app la borras tú en api.slack.com/apps.", more: "Añadir canales…", faster: "Recibir al instante…", row: "A la espera de que un administrador apruebe la app",
    why: {
      time: "Tardó demasiado y se ha detenido.", code: "Slack no aceptó el código. Cada comando sirve una sola vez: empieza de nuevo para obtener otro.", org: "Este Slack es de una organización con varios espacios de trabajo. Conéctalo a mano.", full: "Un espacio gratuito admite 10 apps y el tuyo está lleno. Quita una en Slack e inténtalo de nuevo.",
      denied: "Un administrador ha rechazado la app.", admin: "Un administrador debe aprobar la app, pero no se pudo enviar la solicitud.", broke: "El programa de inicio de sesión de Slack no arrancó. Inténtalo de nuevo o conecta a mano.", old: "Slack ya no acepta la versión del programa de inicio de sesión que usa Shikigami. Actualiza Shikigami o conecta a mano.", offline: "No se puede conectar con Slack. Revisa la red e inténtalo de nuevo.", slack: "Slack no permitió crear la app.", late: "Nadie aprobó la app en 7 días y la solicitud se ha retirado.", ended: "Slack cerró la sesión mientras se esperaba la aprobación. Empieza de nuevo.",
    },
    lacks: { system: "Slack no ofrece su programa de inicio de sesión para este ordenador. Conéctalo a mano.", download: "No se pudo descargar el programa de inicio de sesión de Slack. Revisa la red.", gone: "Slack ya no acepta la versión del programa de inicio de sesión que usa Shikigami. Actualiza Shikigami o conecta a mano.", checksum: "El archivo descargado no es el que publicó Slack y se ha borrado.", broken: "El programa descargado no se puede abrir en este ordenador." },
  },
};
