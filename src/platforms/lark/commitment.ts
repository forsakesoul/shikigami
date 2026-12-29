// Wording that commits the user (#129): taking on work, promising a time, agreeing to a plan. The user decides
// that, through `party send --ask`. Narrow on purpose: a fact ("看了日志，是 token 过期") must pass.
const COMMIT_PATTERNS: RegExp[] = [
  /(?:我们这边|我这边|我们|咱们|这边|我)(?:来|会|去|就|马上)(?:改|做|修|弄|搞|处理|跟进|加|安排|上线|发版)(?![了过])/g,
  /(?:服务端|后端|前端|客户端)来(?:改|做|修|弄|搞|处理|跟进|加)/g,
  /(?:今天|今晚|明天|明早|后天|下午|晚上|马上|待会儿?|一会儿?|稍后|这周|本周|下周)(?:内|之前|前)?就?(?:给你|给到|发你|改好|修好|搞定|弄好|上线|上正式|上生产|合进|合到|提测|发版|交付)(?![的了过])/g,
  /(?:可以|行|好的?|没问题|OK|ok)[，,、 ]+(?:做|改|搞|弄|安排)(?![法式到成])/g,
  /(?:同意|答应)(?:你们?)?的?(?:方案|做法|说的|这个)|就?按你们?(?:说的|的方案)(?:来|做|办|改)|包在我身上|交给我|安排上/g,
  /\b(?:I|we)(?:['’]ll| will)\s+(?:fix|do|change|handle|ship|add|update|implement|deploy|merge|take care)\b/gi,
  // "I'll get back to you tomorrow" only says that somebody is on it (holding.ts).
  /\b(?:I|we)(?:['’]ll| will)\s+(?:send|finish|push|share|deliver|get (?!back)|have (?!an? look))[^.!?\n]{0,40}?\b(?:today|tonight|tomorrow|this (?:morning|afternoon|evening|week)|next week|(?:mon|tues|wednes|thurs|fri|satur|sun)day|in (?:an?|\d+) (?:minute|hour|day)s?)\b/gi,
  /\b(?:by|before)\s+(?:today|tonight|tomorrow|EOD|end of (?:day|the day|week)|this week|next week)\b/gi,
  /\b(?:sounds good|agreed|deal)\b[,.! ]*(?:let['’]s|I['’]ll|we['’]ll)/gi,
  /\b(?:leave (?:it|this|that) (?:to|with) me|(?:you can )?count on me)\b/gi,
];

// Japanese leaves out who does it. 修正します alone, with a time or with 私 is a promise; "ボタンを押すと更新します" is what a program does.
const WORK_JA = "(?:修正|対応|実装|追加|変更|更新|作成|手配|デプロイ|リリース|マージ|反映|提出|納品|発送|送付|送信|共有|用意|準備|処理|調整)";
const DOES_JA = "(?<!(?:自動|勝手)[^。！？!?\\n]{0,24})(?:" + WORK_JA + "を?(?:し|いたし|致し|しておき|させていただき|させて頂き)|やり|やっておき|直し|直しておき|(?:お)?送り|(?:お)?渡し|仕上げ|終わらせ|作り|出し|進め|届け)ます(?!か|と|よう)";
/** Not in a clause about what runs by itself. */
const BY_ITSELF = "(?<!(?:毎|自動|バッチ|ジョブ|cron)[^。！？!?\\n]{0,24})";
const COMMIT_JA: RegExp[] = [
  BY_ITSELF + "(?:(?:私|わたし|僕|俺)(?:たち)?(?:が|は|の(?:方|ほう)で)|(?:弊社|当社|うち|こちら|当方)(?:が|で|の(?:方|ほう)で|側で))[^。！？!?\\n]{0,14}?" + DOES_JA,
  BY_ITSELF + "(?:今日|本日|今晩|今夜|明日|明朝|明後日|あさって|今週|来週|今月|来月|週末|週明け|[月火水木金土日]曜日?|午前|午後|夕方|\\d+[時日分]|すぐ|後で|あとで|後ほど|のちほど)[^。！？!?\\n]{0,18}?" + DOES_JA,
  "(?:^|[。！!\\n]|ので、?)\\s*(?:(?:はい|OK(?:です)?|了解(?:です|しました|いたしました)?|承知(?:しました|いたしました|です)?|わかりました|分かりました)[、。！!\\s]*)?(?:至急|早急に|早速)?" + DOES_JA + "(?=[ねよ]?\\s*(?:[。！!\\n]|$))",
  BY_ITSELF + WORK_JA + "を?(?:いたし|致し|させていただき|させて頂き)ます(?!か)",
  "(?:その|この|ご提案の|おっしゃる|言われた)(?:方針|方向性?|案|内容|形|通り|とおり|やり方|スケジュール|日程)(?:で|に)[^。、？?\\n]{0,4}(?:(?:進め|いき|やり|し)(?:ます|ましょう)|お願いします|大丈夫です|問題(?:ない|ありません))(?!か|でしょうか)",
  "(?<!に)(?:お)?任せてください|(?<!に)お任せください|(?:お引き受け|引き受け|請け負い|お?約束し)ます(?!か)",
  "(?:私|僕|俺|こっち|うち)(?:が|で)[^。！？!?\\n]{0,10}(?:やる|やっとく|直す|直しとく|対応する|修正する|送る)(?:ね|よ|わ|から)?(?=[。！!、\\s]|$)",
].map((s) => new RegExp(s, "gu"));

// Spanish: with word borders that know accents, since "lo arregló ayer" is news and "lo arreglo" is not.
const L = "(?<!\\p{L})", R = "(?!\\p{L})", ASKED = "(?![^.!;\\n]*\\?)";
const NOT_ES = "(?<!(?<!\\p{L})(?:no|nadie|nunca) (?:(?:me|te|se|os|les?|l[oa]s?) )*)";
const DO_ES = "(?:hac[eé]|arregl[aá]|corr?eg[ií]|cambi[aá]|sub[ií]|public[aá]|despleg[aá]|añad[ií]|agreg[aá]|implement[aá]|envi[aá]|mand[aá]|entreg[aá]|termin[aá]|actualiz[aá]|resolv[eé]|solucion[aá]|prepar[aá])r";
const DAY_ES = "(?:hoy|mañana|esta (?:mañana|tarde|noche|semana)|(?:(?:el|este) )?(?:lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)|la (?:semana que viene|próxima semana)|(?:el )?(?:mediodía|final del día|fin de semana))";
const COMMIT_ES: RegExp[] = [
  NOT_ES + L + "(?:har|arreglar|corregir|cambiar|subir|publicar|desplegar|añadir|agregar|implementar|enviar|mandar|entregar|terminar|actualizar|resolver|solucionar|preparar|tendr)(?:[eé]|emos)" + R + ASKED,
  NOT_ES + L + "(?:voy|vamos) a " + DO_ES + "(?:te|os|les?)?(?:l[oa]s?)?" + R + ASKED,
  // "si lo cambio, falla" says what happens, "ya lo arreglamos" and "lo arreglamos ayer" what has happened.
  NOT_ES + "(?<!(?<!\\p{L})(?:si|cuando|c[oó]mo|que|siempre) (?:(?:te|se|os|les?) )?)" + L + "(?:(?:te|se|os|les?) )?l[oa]s? (?:arreglo|corrijo|cambio|hago|subo|publico|despliego|añado|agrego|implemento|env[ií]o|mando|entrego|termino|actualizo|resuelvo|soluciono|preparo|hacemos|(?<!(?:ya|ayer) (?:(?:te|se|os|les?) )?l[oa]s? )(?:arreglamos|corregimos|cambiamos|subimos|enviamos|mandamos))" + R + "(?![^.!;\\n]*(?<!\\p{L})(?:ayer|anoche|pasad[oa])(?!\\p{L}))" + ASKED,
  NOT_ES + L + "(?:me encargo|me ocupo|nos encargamos|nos ocupamos)" + R + "(?! de(?:l| la| los| las)(?!\\p{L}))" + ASKED,
  L + "(?:cuenta con(?:migo| ello)|dalo por hecho|me comprometo|te lo prometo|d[eé]jamelo(?: a m[ií])?|trato hecho|hagámoslo)" + R,
  "(?:" + L + "(?:para|antes de|antes del) )" + DAY_ES + R + "[^.!?\\n]{0,16}" + L + "(?:list[oa]s?|hech[oa]s?|arreglad[oa]s?|terminad[oa]s?|lo tienes|lo tendr[aá]s)" + R + ASKED,
  NOT_ES + L + "(?:(?:estar[aá]n?|lo tendr[aá]s|lo tienes|te lo tengo)(?: (?:list[oa]s?|hech[oa]s?|arreglad[oa]s?|terminad[oa]s?))?)" + R + "[^.!?\\n]{0,8}" + L + DAY_ES + R + ASKED,
  NOT_ES + L + "(?:acepto|aceptamos) (?:l[ao]s?|el|tu|su|ese|esa) (?:propuesta|plan|fechas?|plazos?|condiciones)" + R + "|" + L + "(?:lo )?(?:hacemos|vamos|seguimos) (?:con )?(?:tu|su|ese) (?:plan|propuesta|idea)" + R + ASKED,
].map((s) => new RegExp(s, "giu"));

/** Excerpts of `text` that commit the user to work, a time or someone's plan. */
export function commitmentHits(text: string): string[] {
  const hits: string[] = [], whole = text.normalize("NFC");
  for (const re of [...COMMIT_PATTERNS, ...COMMIT_JA, ...COMMIT_ES]) for (const m of whole.matchAll(re)) hits.push(m[0].trim());
  return [...new Set(hits)];
}
