// The page about what to do when something does not work. Facts come from docs/ and from the words of the app: change them there first.
import { PLAIN } from "./privacy.ts";
import { GH } from "./words.ts";

/** Each entry: what one sees, why, and what to do. */
export interface Help { title: string; description: string; home: string; lead: string; why: string; do: string; items: [string, string, string][]; stillH: string; still: string }
const pre = (s: string) => `<pre><code>${s}</code></pre>`;
const SH = "curl -fsSL https://shikigami.leeguoo.com/install.sh | sh";

export const helpZh: Help = {
  title: "出问题了怎么办", description: "式神连不上、不回消息、只写草稿、更新卡住时，原因是什么，怎么办。", home: "回首页", why: "原因", do: "怎么办",
  lead: "最常见的十种情况。不想自己查，就跟你的 AI 说「看看式神出了什么问题」，它会运行 <code>shikigami doctor</code>，把原因告诉你。",
  items: [
    ["App 一直连不上式神", "可能正在更新，一般一分钟内就好。一直这样，多半是某个聊天软件的工具没有回应，把整个 App 拖住了。", "页面上会写卡在哪个软件。比如卡在微信，点「先跳过微信」，别的就能先用。页面上没写卡在哪里的是旧版，更新一下：" + pre("shikigami upgrade")],
    ["同事发了消息，式神没有回", "常见的有四种：这个聊天没有交给它；你刚在里面说过话，它让开五分钟；点了「暂停」；它看过，觉得不用回。", "打开 App 的「对话」，看这个聊天在不在、是不是暂停了。看不出来就让 AI 运行 <code>shikigami doctor</code>。"],
    ["只看到草稿，没有发出去", "新接的聊天软件都先「试写」，只写给你看，不发。", "看过几条觉得行，就在 App 的总览里关掉「试写」。"],
    ["提示登录过期，新消息没有人回", "聊天软件的登录隔一段时间会失效。", "打开「设置 &gt; 聊天软件」，点那一行的「登录」。原来的设置和接管的聊天都还在。"],
    ["微信连不上，或者「没有回应」", "替你回微信的是另外装的一个专用微信。它没打开、没登录，式神就读不到。", "在「设置 &gt; 聊天软件」点「打开微信」，在打开的那个微信里登录。你平时用的微信不受影响。只有 Apple 芯片的 Mac 能用。"],
    ["提示 AI 额度用完，或者没有登录", "回复是你自己的 Claude Code、Codex 等工具写的，用的是你在那里的账号和额度。", "额度恢复后它自己接着回，超过半小时的消息不补，要你自己回。着急就到设置里换一个 AI。没有登录的，打开那个工具登录一次。"],
    ["合上盖子或者到了晚上，就不回了", "Mac 睡眠或断网时，式神也停着。", "让这台 Mac 接着电源、开着盖子，在系统设置里关掉自动睡眠。只关屏幕没关系。"],
    ["要你决定的事没有弹出来", "macOS 没有允许式神弹通知。", "App 的总览上会写「macOS 没让式神弹通知」，点旁边的「去允许」。"],
    ["用 Homebrew 装或更新时，停在那里不动", "macOS 有时不答复 Homebrew 运行的程序，它就一直等着，也不报错。", "按 Ctrl-C，改用安装脚本：" + pre(SH) + "以前已经用 Homebrew 装好的，运行 <code>shikigami upgrade</code>。提示找不到命令，就先运行 <code>brew link shikigami</code>。"],
    ["终端里说找不到 shikigami", "命令装在 <code>~/.local/bin</code>，新 Mac 的终端默认不看这个文件夹。App 和值班不受影响。", "运行一次，再开一个新终端：" + pre("echo 'export PATH=\"$HOME/.local/bin:$PATH\"' &gt;&gt; ~/.zshrc")],
  ],
  stillH: "还是不行", still: `跟你的 AI 说「把这个问题报给式神」，或者到 <a href="${GH}/issues">GitHub</a> 上写一条。写清楚想做什么、看到了什么，别写人名和聊天内容。`,
};

export const helpEn: Help = {
  title: "When something goes wrong", description: "Why Shikigami does not connect, does not answer, only writes drafts or hangs while updating, and what to do.", home: "Home", why: "Why", do: "What to do",
  lead: "The ten most common cases. If you would rather not look yourself, tell your AI “find out what is wrong with Shikigami”. It runs <code>shikigami doctor</code> and tells you why.",
  items: [
    ["The app cannot reach Shikigami", "It may be updating, which usually takes less than a minute. If it stays like this, the tool for one of your chat apps most likely does not answer and holds up the whole app.", "The page says which app it got stuck at. If that is WeChat, press “Skip WeChat for now” and use everything else. If the page does not say where it got stuck, your version is old. Update it:" + pre("shikigami upgrade")],
    ["Somebody wrote and Shikigami did not answer", "There are four usual reasons: the chat was not handed over, you wrote there yourself in the last five minutes, it is paused, or Shikigami read the message and saw no need to answer.", "Open Chats in the app and see whether the chat is there and whether it is paused. If that does not explain it, have your AI run <code>shikigami doctor</code>."],
    ["There are drafts, but nothing is sent", "Every newly connected chat app starts with drafts that only you see.", "Once you like what it writes, turn off Trial on the overview of the app."],
    ["The sign-in expired and nobody answers", "Chat apps end a sign-in after a while.", "Open Settings &gt; Chat apps and press “Sign in” in that row. Your settings and the chats it covers are kept."],
    ["WeChat does not connect or does not answer", "Replies in WeChat go through a second WeChat, installed for this. While it is closed or signed out, Shikigami cannot read anything.", "Press “Open WeChat” in Settings &gt; Chat apps and sign in there. The WeChat you normally use is not touched. This needs a Mac with Apple silicon."],
    ["The AI has no quota left or is not signed in", "Replies are written by your own Claude Code, Codex or similar tool, with your account and quota there.", "It goes on by itself once there is quota again. Messages older than half an hour are left for you to answer. If you cannot wait, choose another AI in the settings. If it is not signed in, open that tool and sign in once."],
    ["It stops when the lid is closed or at night", "While the Mac sleeps or is offline, Shikigami stops too.", "Keep the Mac plugged in with the lid open, and turn off automatic sleep in System Settings. The display may turn off."],
    ["Nothing pops up when you have to decide", "macOS does not allow Shikigami to show notifications.", "The overview then says “macOS does not show Shikigami’s notifications”. Press “Allow…” next to it."],
    ["Homebrew hangs while installing or updating", "macOS sometimes does not answer a program that Homebrew runs. Homebrew then waits forever and shows no error.", "Press Ctrl-C and use the installer instead:" + pre(SH) + "If you had already installed it with Homebrew, run <code>shikigami upgrade</code>. If the command is not found, run <code>brew link shikigami</code> first."],
    ["The terminal cannot find shikigami", "The command is in <code>~/.local/bin</code>, where the terminal of a new Mac does not look. The app and on-call are not affected.", "Run this once, then open a new terminal:" + pre("echo 'export PATH=\"$HOME/.local/bin:$PATH\"' &gt;&gt; ~/.zshrc")],
  ],
  stillH: "Still not working?", still: `Tell your AI “report this problem to Shikigami”, or write it up on <a href="${GH}/issues">GitHub</a>. Say what you wanted to do and what you saw. Leave out names and what was said in chats.`,
};

export const helpJa: Help = {
  title: "うまく動かないとき", description: "式神につながらない、返信しない、下書きしか書かない、更新が止まる。その原因と直し方。", home: "ホームへ", why: "原因", do: "直し方",
  lead: "よくある 10 の場面です。自分で調べたくなければ、お使いの AI に「式神の調子が悪い原因を調べて」と頼んでください。AI が <code>shikigami doctor</code> を実行し、原因を教えてくれます。",
  items: [
    ["アプリが式神につながらない", "更新中かもしれません。ふつうは 1 分以内に終わります。ずっと続くときは、どれかのチャットアプリ用のツールが応答せず、アプリ全体を止めている可能性が高いです。", "どのアプリで止まっているかが画面に出ます。WeChat なら「WeChat をいったん飛ばす」を押せば、ほかは使えます。止まっている場所が出ないのは古い版です。更新してください。" + pre("shikigami upgrade")],
    ["メッセージが来たのに式神が返信しない", "よくある原因は 4 つです。そのチャットを任せていない。5 分以内に自分で書き込んだ。一時停止している。式神が読んで、返信は不要と判断した。", "アプリの「チャット」で、そのチャットがあるか、一時停止していないかを見てください。それでも分からなければ、AI に <code>shikigami doctor</code> を実行してもらってください。"],
    ["下書きだけで送信されない", "新しくつないだチャットアプリは「試し書き」から始まります。下書きを見せるだけで、送信しません。", "何件か見て問題なければ、アプリの概要で「試し書き」をオフにしてください。"],
    ["ログインの期限が切れ、返信が止まった", "チャットアプリのログインは、しばらくすると切れます。", "「設定 &gt; チャットアプリ」を開き、その行の「ログイン」を押してください。設定と任せたチャットはそのまま残ります。"],
    ["WeChat につながらない、応答がない", "WeChat の返信には、別に入れた専用の WeChat を使います。閉じているかログアウトしていると、式神は読めません。", "「設定 &gt; チャットアプリ」で「WeChat を開く」を押し、開いた WeChat でログインしてください。ふだん使う WeChat には影響しません。Apple シリコンの Mac が必要です。"],
    ["AI の利用枠を使い切った、またはログインしていない", "返信を書くのは、お使いの Claude Code や Codex などです。そのアカウントと利用枠を使います。", "枠が戻れば自動で再開します。30 分より前のメッセージには返信しないので、ご自分で返してください。急ぐときは設定で別の AI を選べます。ログインしていない場合は、そのツールを開いて一度ログインしてください。"],
    ["ふたを閉じたときや夜に返信が止まる", "Mac がスリープ中かオフラインのときは、式神も止まります。", "Mac を電源につなぎ、ふたを開けたままにして、システム設定で自動スリープをオフにしてください。画面は消えてもかまいません。"],
    ["判断が必要なのに通知が出ない", "macOS が式神の通知を許可していません。", "アプリの概要に「macOS が式神の通知を許可していません」と出ます。横の「許可する…」を押してください。"],
    ["Homebrew でのインストールや更新が止まる", "Homebrew が動かすプログラムに macOS が応答しないことがあります。Homebrew はエラーも出さずに待ち続けます。", "Ctrl-C で止めて、インストール用スクリプトを使ってください。" + pre(SH) + "以前に Homebrew で入れてある場合は <code>shikigami upgrade</code> を実行してください。コマンドが見つからなければ、先に <code>brew link shikigami</code> を実行します。"],
    ["ターミナルで shikigami が見つからない", "コマンドは <code>~/.local/bin</code> にあります。新しい Mac のターミナルはこの場所を探しません。アプリと当番には影響しません。", "一度だけ次を実行し、新しいターミナルを開いてください。" + pre("echo 'export PATH=\"$HOME/.local/bin:$PATH\"' &gt;&gt; ~/.zshrc")],
  ],
  stillH: "それでも直らないとき", still: `お使いの AI に「この問題を式神に報告して」と頼むか、<a href="${GH}/issues">GitHub</a> に書いてください。何をしようとして、何が起きたかを書き、人の名前やチャットの内容は書かないでください。`,
};

export const helpEs: Help = {
  title: "Si algo no funciona", description: "Por qué Shikigami no conecta, no responde, solo escribe borradores o se queda parado al actualizar, y qué hacer.", home: "Inicio", why: "Por qué", do: "Qué hacer",
  lead: "Los diez casos más comunes. Si prefieres no buscar tú, dile a tu IA «mira qué le pasa a Shikigami». Ejecuta <code>shikigami doctor</code> y te dice la causa.",
  items: [
    ["La app no conecta con Shikigami", "Puede que se esté actualizando, y suele tardar menos de un minuto. Si sigue así, lo más probable es que la herramienta de una app de chat no responda y frene toda la app.", "La página dice en qué app se quedó parado. Si es WeChat, pulsa el botón para saltarlo por ahora y usa lo demás. Si la página no dice dónde se paró, tu versión es antigua. Actualízala:" + pre("shikigami upgrade")],
    ["Alguien escribió y Shikigami no respondió", "Hay cuatro causas habituales: no le dejaste ese chat, tú escribiste ahí en los últimos cinco minutos, está en pausa, o leyó el mensaje y vio que no hacía falta responder.", "Abre Chats en la app y mira si el chat está ahí y si está en pausa. Si no queda claro, pide a tu IA que ejecute <code>shikigami doctor</code>."],
    ["Hay borradores, pero no se envía nada", "Cada app de chat recién conectada empieza con borradores que solo ves tú.", "Cuando te guste lo que escribe, desactiva Prueba en el resumen de la app."],
    ["La sesión caducó y nadie responde", "Las apps de chat cierran la sesión al cabo de un tiempo.", "Abre Ajustes &gt; Apps de chat y pulsa «Iniciar sesión» en esa fila. Se conservan los ajustes y los chats que cubre."],
    ["WeChat no conecta o no responde", "Las respuestas en WeChat pasan por un segundo WeChat instalado para esto. Si está cerrado o sin sesión, Shikigami no puede leer nada.", "Pulsa «Abrir WeChat» en Ajustes &gt; Apps de chat e inicia sesión ahí. El WeChat que usas siempre no se toca. Hace falta un Mac con chip de Apple."],
    ["La IA se quedó sin cuota o sin sesión", "Las respuestas las escribe tu propio Claude Code, Codex u otra herramienta, con tu cuenta y tu cuota.", "Sigue solo cuando vuelve a haber cuota. Los mensajes de hace más de media hora quedan para que los respondas tú. Si tienes prisa, elige otra IA en los ajustes. Si falta la sesión, abre esa herramienta e iníciala una vez."],
    ["Deja de responder con la tapa cerrada o de noche", "Si el Mac está en reposo o sin red, Shikigami también se para.", "Deja el Mac enchufado y con la tapa abierta, y desactiva el reposo automático en Ajustes del Sistema. La pantalla sí puede apagarse."],
    ["No aparece ningún aviso cuando tienes que decidir", "macOS no permite que Shikigami muestre notificaciones.", "El resumen dice entonces «macOS no muestra las notificaciones de Shikigami». Pulsa «Permitir…» al lado."],
    ["Homebrew se queda parado al instalar o actualizar", "A veces macOS no responde a un programa que ejecuta Homebrew. Homebrew se queda esperando y no muestra ningún error.", "Pulsa Ctrl-C y usa el instalador:" + pre(SH) + "Si ya lo tenías instalado con Homebrew, ejecuta <code>shikigami upgrade</code>. Si no encuentra el comando, ejecuta antes <code>brew link shikigami</code>."],
    ["La terminal no encuentra shikigami", "El comando está en <code>~/.local/bin</code>, donde la terminal de un Mac nuevo no busca. La app y la guardia no se ven afectadas.", "Ejecuta esto una vez y abre otra terminal:" + pre("echo 'export PATH=\"$HOME/.local/bin:$PATH\"' &gt;&gt; ~/.zshrc")],
  ],
  stillH: "¿Sigue sin funcionar?", still: `Dile a tu IA «informa de este problema a Shikigami», o escríbelo en <a href="${GH}/issues">GitHub</a>. Cuenta qué querías hacer y qué viste. No pongas nombres ni lo que se dijo en los chats.`,
};

export const helpKo: Help = {
  title: "문제가 생겼을 때", description: "Shikigami에 연결되지 않거나, 답장하지 않거나, 초안만 쓰거나, 업데이트가 멈췄을 때의 원인과 해결 방법.", home: "홈으로", why: "원인", do: "해결 방법",
  lead: "가장 흔한 열 가지 경우입니다. 직접 찾아보기 번거로우면 쓰고 있는 AI에게 “Shikigami에 무슨 문제가 있는지 봐 줘”라고 하세요. AI가 <code>shikigami doctor</code>를 실행해 원인을 알려 줍니다. 앱에는 아직 한국어가 없어 버튼 이름은 영어로 적었습니다.",
  items: [
    ["앱이 Shikigami에 연결되지 않습니다", "업데이트 중일 수 있으며 보통 1분 안에 끝납니다. 계속 그러면 채팅 앱 중 하나의 도구가 응답하지 않아 앱 전체가 멈춘 경우가 많습니다.", "어느 앱에서 멈췄는지 화면에 나옵니다. WeChat이라면 ‘Skip WeChat for now’를 누르고 나머지를 먼저 쓰세요. 멈춘 곳이 나오지 않으면 이전 버전입니다. 업데이트하세요." + pre("shikigami upgrade")],
    ["메시지가 왔는데 Shikigami가 답하지 않습니다", "흔한 이유는 네 가지입니다. 그 채팅을 맡기지 않았거나, 5분 안에 직접 글을 썼거나, 일시 정지했거나, 읽어 보고 답할 필요가 없다고 판단한 경우입니다.", "앱의 Chats에서 그 채팅이 있는지, 일시 정지 상태인지 확인하세요. 그래도 모르겠으면 AI에게 <code>shikigami doctor</code>를 실행해 달라고 하세요."],
    ["초안만 있고 전송되지 않습니다", "새로 연결한 채팅 앱은 나만 보는 초안부터 시작합니다.", "몇 개 보고 마음에 들면 앱의 Overview에서 Trial을 끄세요."],
    ["로그인이 만료되어 답장이 멈췄습니다", "채팅 앱의 로그인은 시간이 지나면 풀립니다.", "Settings &gt; Chat apps를 열고 해당 줄의 ‘Sign in’을 누르세요. 설정과 맡긴 채팅은 그대로 남습니다."],
    ["WeChat이 연결되지 않거나 응답하지 않습니다", "WeChat 답장은 따로 설치한 전용 WeChat으로 보냅니다. 그 앱이 닫혀 있거나 로그아웃되어 있으면 Shikigami가 읽을 수 없습니다.", "Settings &gt; Chat apps에서 ‘Open WeChat’을 누르고 열린 WeChat에서 로그인하세요. 평소 쓰는 WeChat에는 영향이 없습니다. Apple 칩 Mac이 필요합니다."],
    ["AI 사용량을 다 썼거나 로그인되어 있지 않습니다", "답장은 내가 쓰는 Claude Code, Codex 같은 도구가 그 계정과 사용량으로 씁니다.", "사용량이 회복되면 알아서 이어 갑니다. 30분이 지난 메시지에는 답하지 않으니 직접 답하세요. 급하면 설정에서 다른 AI를 고르세요. 로그인되어 있지 않으면 그 도구를 열어 한 번 로그인하세요."],
    ["덮개를 닫거나 밤이 되면 답하지 않습니다", "Mac이 잠자기 상태이거나 오프라인이면 Shikigami도 멈춥니다.", "Mac을 전원에 연결하고 덮개를 연 채로 두고, 시스템 설정에서 자동 잠자기를 끄세요. 화면은 꺼져도 됩니다."],
    ["결정할 일이 있는데 알림이 뜨지 않습니다", "macOS가 Shikigami의 알림을 허용하지 않은 상태입니다.", "Overview에 ‘macOS does not show Shikigami’s notifications’라고 나오면 옆의 ‘Allow…’를 누르세요."],
    ["Homebrew로 설치하거나 업데이트할 때 멈춥니다", "Homebrew가 실행한 프로그램에 macOS가 응답하지 않을 때가 있습니다. Homebrew는 오류 없이 계속 기다립니다.", "Ctrl-C를 누르고 설치 스크립트를 쓰세요." + pre(SH) + "전에 Homebrew로 설치해 두었다면 <code>shikigami upgrade</code>를 실행하세요. 명령을 찾을 수 없다고 나오면 먼저 <code>brew link shikigami</code>를 실행하세요."],
    ["터미널에서 shikigami를 찾을 수 없습니다", "명령은 <code>~/.local/bin</code>에 있는데, 새 Mac의 터미널은 이 폴더를 찾지 않습니다. 앱과 당번에는 영향이 없습니다.", "한 번 실행한 뒤 새 터미널을 여세요." + pre("echo 'export PATH=\"$HOME/.local/bin:$PATH\"' &gt;&gt; ~/.zshrc")],
  ],
  stillH: "그래도 안 되면", still: `쓰고 있는 AI에게 “이 문제를 Shikigami에 보고해 줘”라고 하거나 <a href="${GH}/issues">GitHub</a>에 적어 주세요. 무엇을 하려 했고 무엇을 봤는지 쓰고, 사람 이름과 채팅 내용은 빼 주세요.`,
};

export const helpPage = (h: Help, lang: string, brand: string, url: string, tongues: string, alternates: string): string => `<!doctype html>
<html lang="${lang}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h.title} · ${brand}</title>
<meta name="description" content="${h.description}">
<link rel="canonical" href="${url}">
${alternates}
<style>
${PLAIN}
details{border-top:1px solid #8886;padding:.9rem 0}details:last-of-type{border-bottom:1px solid #8886}summary{cursor:pointer;font-weight:600}
dl{margin:.75rem 0 0;display:grid;grid-template-columns:auto 1fr;gap:.5rem 1.25rem}dt{opacity:.75;white-space:nowrap}dd{margin:0;min-width:0;overflow-wrap:anywhere}
pre{overflow-x:auto;margin:.5rem 0;padding:.75rem 1rem;background:#8882}@media(max-width:480px){dl{grid-template-columns:1fr;gap:.15rem}dd{margin-bottom:.5rem}}
</style>
<main>
<nav><a href="../">${h.home}</a>${tongues}</nav>
<h1>${h.title}</h1>
<p>${h.lead}</p>
${h.items.map(([what, why, how], i) => `<details id="${i + 1}"${i === 0 ? " open" : ""}><summary>${what}</summary><dl><dt>${h.why}</dt><dd>${why}</dd><dt>${h.do}</dt><dd>${how}</dd></dl></details>`).join("\n")}
<h2>${h.stillH}</h2>
<p>${h.still}</p>
</main>
</html>
`;
