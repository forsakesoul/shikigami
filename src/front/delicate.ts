// What is never answered without the user's click, whatever level they set: money, activation codes, accounts and bans. It is
// looked for by words, in the question and in the draft, because an AI that a stranger talks to may be talked round. Too
// wide on purpose: a question too many only waits.
const L = "(?<![\\p{L}])", R = "(?![\\p{L}])";
const WORDS = [
  L + "(?:refund(?:s|ed|ing)?|money[- ]?back|reimburse\\w*|charge[- ]?backs?|invoices?|payments?|paid|pay|pric(?:e|es|ing)|discounts?|licen[cs]es?|licen[cs]e[- ]keys?|activat\\w+|accounts?|bans?|banned|banning|unban\\w*|suspend\\w*|suspension|lawyers?|lawsuits?|compensat\\w+)" + R,
  "退款|退钱|退费|付费|付款|收费|价格|多少钱|发票|赔偿|赔钱|激活|注册码|授权码|序列号|卡密|账号|帐号|账户|封号|封禁|解封|被封|风控|冻结|律师|起诉|投诉",
  "返金|返品|支払|料金|価格|値段|請求書|賠償|アクティベ|ライセンス|シリアル|アカウント|凍結|停止され|(?<![A-Za-z])BAN(?![A-Za-z])|弁護士|訴え",
  L + "(?:reembols\\w*|devoluci[oó]n(?:es)?|devolver|pag(?:o|os|ar|u[eé])|precios?|facturas?|descuentos?|licencias?|activa(?:ci[oó]n|r|do)|c[oó]digos? de activaci[oó]n|cuentas?|bane\\w*|bloque(?:o|ada?|aron|an)|suspendid\\w*|abogad\\w+|denuncia\\w*|indemniza\\w*)" + R,
].map((x) => new RegExp(x, "iu"));
export const delicate = (text: string): boolean => { const t = text.normalize("NFKC"); return WORDS.some((r) => r.test(t)); };
