// Rules that hold a message back have to know all four languages, and let facts pass in each.
import { expect, test } from "bun:test";
import { commitmentHits } from "../src/platforms/lark/commitment.ts";
import { holds } from "../src/platforms/lark/holding.ts";
import { refusal } from "../src/platforms/lark/memory.ts";
import { requestHits } from "../src/platforms/lark/request.ts";

const missed = (find: (s: string) => string[], list: string[]) => list.filter((s) => find(s).length === 0);
const wrong = (find: (s: string) => string[], list: string[]) => list.map((s) => [s, find(s)] as const).filter(([, h]) => h.length > 0);

test("a promise in Japanese is caught, a fact passes", () => {
  expect(missed(commitmentHits, ["修正します", "了解です、対応します。", "私が修正します", "こちらで対応します", "明日までに送ります", "確認しました。明日の午前中に修正版を送ります。", "今日中に直しますね", "原因が分かったので修正します", "弊社で対応いたします", "その方針で進めます",
    "おっしゃる通りにします", "その日程で大丈夫です", "お任せください", "お約束します", "僕がやるよ", "来週リリースします", "修正版は金曜日に共有します", "すぐ対応させていただきます"])).toEqual([]);
  expect(wrong(commitmentHits, ["確認します", "後ほど連絡します", "少々お待ちください", "昨日修正しました", "修正済みです", "対応しますか？", "対応しません", "ボタンを押すと画像を更新します", "毎日午後3時にデータを更新します", "明日の夜に自動で更新します", "バッチは3時に処理します", "ログを見ました。トークンの期限切れです",
    "明日はお休みです", "開発チームにお任せください", "この内容で問題ありませんか", "私が昨日直しました", "明日リリースされる予定です", "修正すると動きます", "エラーは認証のところで出ています"])).toEqual([]);
});
test("a promise in Spanish is caught, a fact passes", () => {
  expect(missed(commitmentHits, ["lo arreglo mañana", "Lo haré hoy", "te lo mando esta tarde", "voy a arreglarlo", "Voy a enviártelo mañana", "me encargo", "me ocupo de arreglarlo", "vale, lo hacemos así", "para mañana está listo", "lo tendrás el lunes", "cuenta con ello", "trato hecho", "acepto el plan", "mañana lo subimos", "ya lo hago"])).toEqual([]);
  expect(wrong(commitmentHits, ["lo reviso", "voy a mirar los logs", "te digo luego", "ya lo arreglé", "lo arregló ayer", "lo arreglamos ayer", "ya lo arreglamos", "el servidor se actualiza mañana", "la copia se hará esta noche", "¿quién lo arregla?", "¿lo cambio o lo dejo?", "si lo cambio, falla", "la reunión es mañana", "no lo haré",
    "el arreglo está en la rama", "el error ya está corregido", "el cambio falla en producción", "¿lo haremos mañana?", "Pedro se encarga de los pagos"])).toEqual([]);
});
test("English: a time with what is sent, and curly quotes", () => {
  expect(missed(commitmentHits, ["I’ll fix it", "I'll send you the new version tomorrow", "We'll have it ready this week", "I'll get it done in an hour", "leave it to me"])).toEqual([]);
  expect(wrong(commitmentHits, ["I'll get back to you tomorrow", "I'll have a look tomorrow", "I'll check today", "It went out yesterday", "The job will send it tomorrow", "I sent it this morning"])).toEqual([]);
});
test("asking for something in Japanese is caught, facts and greetings pass", () => {
  expect(missed(requestHits, ["ログを送ってください", "ファイルを共有していただけますか", "ご確認をお願いします", "修正お願いします", "教えてもらえますか", "決まったら連絡してください", "ご確認ください", "明日までに直してほしいです", "これ見てくれる？", "お知らせください", "ご対応いただければ助かります", "ボタンの色を変更しておいて", "確認して。"])).toEqual([]);
  expect(wrong(requestHits, ["よろしくお願いします", "お願いします", "少々お待ちください", "ご安心ください", "ありがとうございます", "送っていただきありがとうございます", "教えてくれてありがとう", "どのAPIですか", "昨日送ってもらいました", "確認しました", "確認します", "このサーバーがデータを送ってくれるので大丈夫です", "ファイルはグループにあります", "お大事にしてください"])).toEqual([]);
});
test("asking for something in Spanish is caught, facts and thanks pass", () => {
  expect(missed(requestHits, ["¿Puedes enviarme el archivo?", "¿Podrías revisar esto?", "envíame el log", "Mándamelo cuando puedas", "avísame cuando esté", "por favor, revisa el botón", "revisa esto, por favor", "¿me pasas el enlace?", "necesito que me envíes la clave"])).toEqual([]);
  expect(wrong(requestHits, ["ya te lo envié", "el archivo está en el grupo", "¿qué interfaz falla?", "gracias por revisarlo", "me envió el log ayer", "sí, por favor", "el usuario puede cambiar la contraseña", "puedes cambiarlo en los ajustes", "dame un momento", "si me pasas de versión, falla", "el servicio nos manda un webhook"])).toEqual([]);
});
test("what only says that somebody is on it promises nothing and asks for nothing", () => {
  for (const s of ["我先看下", "稍后回复你", "I'll check and get back to you tomorrow", "one moment please", "確認します", "後ほど連絡します", "少々お待ちください", "lo reviso y te digo luego", "dame un momento", "déjame mirarlo"]) expect([s, holds(s), commitmentHits(s), requestHits(s)]).toEqual([s, true, [], []]);
});
test("what is private in a note is private in every language", () => {
  const s = (text: string) => refusal({ path: "a.md", trail: [], text });
  expect(["実家のWi-Fi", "来週入院する", "給与は月末", "東京都の住所", "パスポートの更新"].map(s)).toEqual(["family", "health", "money", "address", "identity"]);
  expect(["el router de mi familia", "la cirugía es en mayo", "la nómina de mayo", "calle Mayor 5", "renovar el pasaporte"].map(s)).toEqual(["family", "health", "money", "address", "identity"]);
  for (const x of ["大丈夫です。サーバーを再起動するだけです", "El servidor se reinicia con systemctl", "la base de datos está en el puerto 5432", "banco de pruebas"]) expect([x, s(x)]).toEqual([x, undefined]);
});
