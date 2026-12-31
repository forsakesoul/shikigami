package main

import (
	"strings"

	"github.com/leeguooooo/shikigami/app/desk"
	"github.com/leeguooooo/shikigami/app/words"
)

const site = "https://shikigami.leeguoo.com/"

// text is what TestFlight says in one language.
type text struct {
	locale string // Apple's name for it
	words  string // the app's, or "" where the app does not speak it: then the news are in English
	path   string // on the website
	about  string // the description of the beta
	news   string // above what a version brought; %s is the version
	small  string // instead, when a version brought nothing that a phone shows
	always string // below it
}

var texts = []text{
	{
		locale: "zh-Hans", words: "zh-Hans", path: "",
		about: `式神是跑在你自己 Mac 上的 AI 秘书，用你自己的账号替你回工作聊天，要你定的才来问你。

这个 App 是它的遥控器，要有一台装了式神的 Mac 才能用（macOS 13 以上，免费）。Mac 要开着，手机扫一下 Mac 上的码就连上。没有 Mac，可以点「先看看演示」，里面全是编的，什么都不会发出去。

连上以后，在手机上能：
· 开关代答，暂停或恢复某个聊天
· 答复请示：同意、不同意
· 看日报，看谁在等你
· 问助手一句

还在开发，会有毛病。遇到了请在 TestFlight 里发反馈。截图里可能有聊天内容，发之前看一眼。`,
		news:   "%s 版新加的，Mac 和手机一起算：",
		small:  "%s 版主要是修毛病。请试试连接 Mac、开关代答和答复请示是不是都正常。",
		always: "还没有 Mac？点「先看看演示」，看看哪里看不懂。",
	},
	{
		locale: "en-US", words: "en", path: "en/",
		about: `Shikigami is an AI secretary that runs on your own Mac. It answers your work chats from your own account and comes to you with what only you can decide.

This app is its remote control, so you need a Mac with Shikigami (macOS 13 or later, free). The Mac has to be on. Scan the code it shows to connect. Without a Mac, choose "Try it with made-up data": everything in there is invented, and nothing is sent.

Once connected, you can on the phone:
· turn answering on and off, pause or resume a chat
· answer requests with yes or no
· read the daily report and see who waits for you
· ask the assistant

It is still in development and has faults. Please tell us about them with TestFlight's feedback. A screenshot may show your chats, so look at it before you send it.`,
		news:   "New in %s, on the Mac and the phone together:",
		small:  "%s mostly repairs things. Please see whether connecting to the Mac, turning answering on and off and answering requests all work.",
		always: "No Mac yet? Choose \"Try it with made-up data\" and tell us what is hard to understand.",
	},
	{
		locale: "ja", words: "ja", path: "ja/",
		about: `式神は、自分の Mac で動く AI 秘書です。あなた自身のアカウントで仕事のチャットに返信し、あなたが決めることだけを確認しに来ます。

このアプリはそのリモコンです。使うには式神を入れた Mac が必要です（macOS 13 以降、無料）。Mac の電源は入れておいてください。Mac に出るコードをスマホで読み取るとつながります。Mac がなくても「デモを見る」で試せます。中身はすべて架空で、何も送信されません。

つながると、スマホでできること：
· 返信のオンとオフ、チャットごとの一時停止と再開
· 確認依頼への返事
· 日報と、返事を待っている人の確認
· アシスタントへの質問

開発中のため、不具合があります。見つけたら TestFlight のフィードバックで教えてください。スクリーンショットにチャットが写っていないか、送る前に確かめてください。`,
		news:   "%s の新しい点（Mac とスマホの両方）：",
		small:  "%s は主に不具合の修正です。Mac との接続、返信のオンとオフ、確認依頼への返事が正しく動くか試してください。",
		always: "Mac がまだない場合は「デモを見る」を開き、分かりにくいところを教えてください。",
	},
	{
		locale: "es-ES", words: "es", path: "es/",
		about: `Shikigami es un secretario de IA que funciona en tu propio Mac. Responde a tus chats de trabajo desde tu cuenta y te consulta lo que solo tú puedes decidir.

Esta app es su mando a distancia: necesitas un Mac con Shikigami (macOS 13 o posterior, gratis). El Mac debe estar encendido. Escanea el código que muestra para conectarte. Sin un Mac, elige «Probar con datos inventados»: todo es ficticio y no se envía nada.

Una vez conectada, desde el teléfono puedes:
· activar y detener las respuestas, pausar o reanudar un chat
· responder sí o no a las solicitudes
· leer el informe diario y ver quién te espera
· preguntar al asistente

Sigue en desarrollo y tiene fallos. Cuéntanoslos con los comentarios de TestFlight. Una captura puede mostrar tus chats: mírala antes de enviarla.`,
		news:   "Novedades de la %s, en el Mac y en el teléfono:",
		small:  "La %s sobre todo corrige fallos. Comprueba que funcionan la conexión con el Mac, activar y detener las respuestas y contestar a las solicitudes.",
		always: "¿Aún sin Mac? Elige «Probar con datos inventados» y dinos qué cuesta entender.",
	},
	{
		locale: "ko", path: "ko/",
		about: `시키가미는 내 Mac에서 돌아가는 AI 비서입니다. 내 계정으로 업무 채팅에 답하고, 내가 정해야 하는 일만 물어봅니다.

이 앱은 그 리모컨입니다. 시키가미를 설치한 Mac이 있어야 합니다(macOS 13 이상, 무료). Mac은 켜져 있어야 하며, Mac에 나온 코드를 휴대폰으로 스캔하면 연결됩니다. Mac이 없으면 "Try it with made-up data"를 눌러 보세요. 모두 지어낸 내용이고 아무것도 보내지 않습니다. 앱에는 아직 한국어가 없어 영어로 나옵니다.

연결하면 휴대폰에서 할 수 있는 일:
· 답장 켜고 끄기, 채팅별 일시 정지와 재개
· 요청에 예 또는 아니요로 답하기
· 일일 보고서와 나를 기다리는 사람 보기
· 도우미에게 묻기

아직 개발 중이라 문제가 있을 수 있습니다. TestFlight 피드백으로 알려 주세요. 스크린샷에 대화가 보일 수 있으니 보내기 전에 확인하세요.`,
		news:   "%s의 새로운 점(Mac과 휴대폰 공통, 영어):",
		small:  "%s은 주로 문제를 고친 버전입니다. Mac 연결, 답장 켜고 끄기, 요청에 답하기가 잘 되는지 봐 주세요.",
		always: "아직 Mac이 없나요? \"Try it with made-up data\"를 눌러 보고 이해하기 어려운 점을 알려 주세요.",
	},
}

// notes are for Apple's reviewers.
const notes = `HOW TO SEE THE APP WITHOUT A MAC
1. Open the app. The first screen asks to be paired with a Mac.
2. Tap "Try it with made-up data", below the button that scans a code.
3. Every page now works with invented people and chats. A line at the top says "Made-up data, not connected to Lark or WeChat". Nothing is sent to anybody.
4. Tap "Leave" in that line to go back to the first screen.
No account or password is needed. The app has no sign-in and nothing to buy.

WHY IT ASKS FOR A MAC
Shikigami is an AI secretary that runs on the user's own Mac and answers the user's work chats there. This app is only its remote control: it shows what the Mac is doing, turns answering on and off, and passes on the user's yes or no. The chats, the accounts and the AI are on the Mac, not in this app, so without a paired Mac there is nothing of the user's to show.

PAIRING, IF YOU WANT TO TRY IT
The Mac app is free: ` + site + `en/ (macOS 13 or later). In the Mac app open Settings > Devices and show the code, then scan it with this app. Both sides show the same six digits, and the Mac asks whether to allow the phone. The camera is used only for that code. The connection between the two is encrypted from end to end.`

// Pages that the phone has. Settings are left out: most of what is new there is about the Mac.
var pages = map[string]bool{"home": true, "daily": true, "assist": true, "chats": true}

const most = 8 // lines about what is new

// whatsNew is what to test in a version, for whoever had an older one last. It is what the app itself says about the
// versions since then.
func (t text) whatsNew(version, since string) string {
	en := words.For("en").Update
	own := en
	if t.words != "" {
		own = words.For(t.words).Update
	}
	var brought []string
	for _, v := range en.Versions() {
		if v == version || v != "next" && since != "" && desk.Older(since, v) && desk.Older(v, version) {
			brought = append(brought, v)
		}
	}
	if en.News[version] == "" {
		brought = append([]string{en.About(version)}, brought...)
	}
	var lines []string
	for _, v := range brought {
		said := own.Items(v)
		for i, x := range en.Items(v) {
			// Every language has the same lines, so that all leave out the same.
			if pages[x.Page] && !strings.Contains(x.Text, "WeChat") && i < len(said) && len(lines) < most {
				lines = append(lines, "· "+said[i].Text)
			}
		}
	}
	if len(lines) == 0 {
		return strings.ReplaceAll(t.small, "%s", version) + "\n\n" + t.always
	}
	return strings.ReplaceAll(t.news, "%s", version) + "\n" + strings.Join(lines, "\n") + "\n\n" + t.always
}
