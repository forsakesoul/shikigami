// "Fixed", "deployed, tests pass": news that asks nothing. Where the user wants it (`party results <chat> <minutes>`) such replies
// are collected for some minutes and wake the session once. Every part of the message has to be known as a result or as "got it";
// whatever is not known goes out at once.
import { isAck } from "./acks.ts";
import { asks, TROUBLE } from "../../urgent.ts";

/** The longest that a result can be kept, in minutes. */
export const MAX_HOLD = 15;
const LONG = 200, HAN = /\p{Script=Han}|[ぁ-ヿ]/u;
const VERB = "(?:修改|修复|改|修|处理|搞|弄|合并|合|发布|发版|发|部署|上线|更新|重启|重跑|配置|配|加|补|删|上传|传|同步|提交|推|跑|切换|切|迁移|解决|恢复|完成|导入|导出|生成|执行|安装|装|升级)", TEST = "(?:测试|验证|回归|用例|单测|构建|编译|流水线|测|跑|CI)";
const DONE = new RegExp([
  VERB + "(?:好|完|掉|过|上|成功|完成|完毕)?(?:了|啦|咯)$", "已经?(?:全部?|都)?" + VERB + "(?:好|完|上|成功|完成|完毕)?$", VERB + "(?:成功|完成|完毕)$", "^(?:都|全部?|已经?)?(?:好了|搞定了?|完成了?)$",
  TEST + "(?:了|过|下来|全部?|都|也|已经?|结果|一切|\\s)*(?:通过|正常|成功)了?$", "(?:恢复|已经?|现在|都)正常了?$", "正常了$",
  "(?:修正|対応|デプロイ|反映|更新|マージ|リリース|再起動|追加|削除|設定)(?:が|を)?(?:完了)?(?:しました|いたしました|済みです|済み|です)$", "完了(?:しました|です)$",
].join("|"), "iu");
const DONE_LATIN = /\b(?:done|fixed|finished|completed|deployed|merged|released|updated|pushed|shipped|restarted|resolved|published|uploaded|installed)\b|\b(?:tests?|build|ci) (?:all |now )*(?:pass(?:es|ed)?|green)\b|\bworks? (?:now|again|fine)\b|\bback to normal\b|\b(?:hecho|arreglad[oa]|terminad[oa]|desplegad[oa]|corregid[oa]|actualizad[oa]|publicad[oa]|resuelt[oa]|fusionad[oa])\b|\bya funciona\b/iu;
/** Not yet, not all, not sure, or something for us in it. */
const DOUBT = /[不没未无别勿误漏丢错你您要需得先再只仅还又才试会将快等暂撤]|但|可是|然而|如果|除了|除非|应该|可能|好像|似乎|大概|估计|貌似|马上|稍后|晚点|明[天早]|今晚|准备|打算|计划|差不多|正在|开始|一半|部分|基本|临时|回滚|注意|记得|ません|ない|まだ|予定|これから|たぶん|かも|思い|たら|ですが|けど|ただ/u;
const DOUBT_LATIN = /n['’]t\b|\b(?:but|not|no|never|except|however|although|though|should|may|maybe|might|probably|seems?|looks|think|guess|hope|need|needs|want|must|wait|if|unless|until|when|once|after|before|will|would|going|to be|be|can|could|soon|tomorrow|later|almost|nearly|partly|half|some|still|only|you|your|try|tried|rolled|revert\w*|instead|wrong|let|get|pero|aún|todavía|casi|falta|si|cuando|quizás?|creo|debería|salvo|excepto|tu|solo|hay que|mañana|luego|después|puedes?)\b/iu;
/** Where to find it: a link, a version, a pull request. */
const PLACE = /^(?:(?:版本|version|commit|pr|mr)\s*[:：]?\s*#?[\w.\-]+|#\d+|v\d[\w.\-]*|<url>)$/i;
const QUESTION = /[?？¿]|[吗么呢]\s*[。.!！~～]*$|谁|怎么|为什么|为啥|哪[个里些]|多少|几点|什么|是不是|有没有|能不能|能否|可不可以|是否|か[。\s]*$/u;

/** A message of ours that wants to know something. The answer is waited for, whatever it says. */
export const isQuestion = (text: string): boolean => QUESTION.test(text);

/** Nothing but the news that something is done or works. */
export function isResult(text: string): boolean {
  const said = text.replace(/https?:\/\/[^\s，。；）)]+/g, "\n<url>\n").replace(/没有?问题/g, "正常").replace(/测试/g, "测");
  if (said.length > LONG || asks(said) || TROUBLE.test(said)) return false;
  const parts = said.replace(/<at\b[^>]*>[^<]*<\/at>/g, " ").replace(/@[^\s,，:：]+/g, " ").replace(/\[(?!image|img|file|video|audio|media|sticker|图|文件|视频|语音)[^\[\]\s]{1,20}\]/gi, " ").replace(/[\p{Extended_Pictographic}\u{FE0F}\u{1F3FB}-\u{1F3FF}]/gu, (x) => (/\d/.test(x) ? x : " "))
    .split(/[\n，,。！!、；;~～]+|\.(?=\s|$)/u).map((x) => x.trim().replace(/\s+/g, " ")).filter((x) => x !== "");
  const kinds = parts.map((x) => (PLACE.test(x) || isAck(x) || /^(?:ok(?:ay)?|好的?|嗯+|はい|vale)$/i.test(x) ? "known" : DOUBT.test(x) || DOUBT_LATIN.test(x) ? "more" : HAN.test(x) ? (DONE.test(x.replace(/[哈啊哦]+$/u, "")) ? "result" : "more") : DONE_LATIN.test(x) ? "result" : "more"));
  return kinds.includes("result") && !kinds.includes("more");
}
