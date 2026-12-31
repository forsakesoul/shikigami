// What time it is where somebody lives: from the city that is known, by a table, without a model. A city that is not
// in it, or a country with several zones, gives nothing.
import type { Database } from "bun:sqlite";
import type { Locale } from "../../i18n.ts";
import { CITIES, cardOf, traitsIn, type Trait } from "./card.ts";
import { apart, appOf, type ApartNote } from "./people.ts";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFKC").trim().toLowerCase().replace(/(?:市|(?<=[东東]京)都)$/u, "").replace(/[\s_'’.-]+/g, "");
/** Those that are not called like their zone, and all names in other scripts. */
const NAMES: Record<string, string> = {
  "Asia/Shanghai": "北京 上海 广州 深圳 杭州 南京 苏州 成都 重庆 武汉 西安 厦门 长沙 珠海 合肥 郑州 天津 青岛 大连 宁波 无锡 佛山 东莞 福州 济南 昆明 贵阳 南宁 海口 三亚 沈阳 长春 哈尔滨 石家庄 太原 南昌 兰州 中国 China",
  "Asia/Tokyo": "东京 大阪 名古屋 福冈 京都 札幌 横滨 日本 Japan Japón", "Asia/Hong_Kong": "香港", "Asia/Taipei": "台北 高雄 台中 台湾 Taiwan", "Asia/Macau": "澳门", "Asia/Singapore": "新加坡", "Asia/Seoul": "首尔 釜山 Busan 韩国",
  "Asia/Bangkok": "曼谷 清迈 普吉 Phuket Chiang_Mai 泰国 Thailand Tailandia", "Asia/Kuala_Lumpur": "吉隆坡", "Asia/Jakarta": "雅加达", "Asia/Manila": "马尼拉 菲律宾 Philippines", "Asia/Ho_Chi_Minh": "胡志明 胡志明市 河内 Hanoi 越南 Vietnam",
  "Asia/Kolkata": "孟买 德里 新德里 班加罗尔 Mumbai Delhi New_Delhi Bangalore Bengaluru 印度 India", "Asia/Dubai": "迪拜 阿布扎比 Abu_Dhabi", "Europe/Istanbul": "伊斯坦布尔", "Europe/Moscow": "莫斯科",
  "Europe/London": "伦敦 曼彻斯特 爱丁堡 Manchester Edinburgh 英国 UK Londres", "Europe/Dublin": "都柏林 爱尔兰 Ireland", "Europe/Paris": "巴黎 里昂 Lyon", "Europe/Berlin": "柏林 慕尼黑 汉堡 法兰克福 Munich Hamburg Frankfurt 德国 Germany Alemania", "Europe/Madrid": "马德里 巴塞罗那 Barcelona Valencia Sevilla",
  "Europe/Lisbon": "里斯本 波尔图 Porto Lisboa", "Europe/Rome": "罗马 米兰 Milan Milano Roma 意大利 Italy Italia", "Europe/Amsterdam": "阿姆斯特丹 荷兰", "Europe/Zurich": "苏黎世 日内瓦 Geneva 瑞士 Switzerland Suiza", "Europe/Vienna": "维也纳", "Europe/Stockholm": "斯德哥尔摩 ストックホルム Estocolmo",
  "America/New_York": "纽约 波士顿 华盛顿 迈阿密 亚特兰大 Boston Miami Atlanta Nueva_York", "America/Chicago": "芝加哥 休斯敦 达拉斯 奥斯汀 Houston Dallas Austin", "America/Denver": "丹佛",
  "America/Los_Angeles": "旧金山 洛杉矶 西雅图 硅谷 San_Francisco Seattle San_Diego Silicon_Valley", "America/Toronto": "多伦多 蒙特利尔 Montreal", "America/Vancouver": "温哥华", "America/Mexico_City": "墨西哥城 Ciudad_de_México CDMX",
  "America/Argentina/Buenos_Aires": "布宜诺斯艾利斯", "America/Sao_Paulo": "圣保罗", "America/Bogota": "波哥大", "America/Lima": "利马",
  "Australia/Sydney": "悉尼", "Australia/Melbourne": "墨尔本", "Australia/Brisbane": "布里斯班", "Australia/Perth": "珀斯", "Pacific/Auckland": "奥克兰 新西兰",
};
let table: Map<string, string> | undefined;
function zones(): Map<string, string> {
  if (table) return table;
  const out = new Map<string, string>();
  // Zones are named after their largest city. "Etc/GMT+8" and the like are no places.
  for (const z of Intl.supportedValuesOf("timeZone")) if (/^(?:Africa|America|Asia|Atlantic|Australia|Europe|Indian|Pacific)\//.test(z)) out.set(plain(z.split("/").at(-1)!), z);
  for (const [z, names] of Object.entries(NAMES)) for (const n of [z.split("/").at(-1)!, ...names.split(" ")]) if (n) out.set(plain(n), z);
  // Cities of one name in two parts of the world.
  for (const n of ["cordoba", "santiago", "merida"]) out.delete(n);
  // The other names of the cities that are recognised in a chat.
  for (const c of CITIES) { const z = c.map((n) => out.get(plain(n))).find((x) => x); if (z) for (const n of c) out.set(plain(n), z); }
  return (table = out);
}
export const zoneOf = (city: string): string | undefined => zones().get(plain(city)) ?? (/^m[eé]xico\b/iu.test(city.trim()) ? undefined : zones().get(plain(city.replace(/ city$/iu, ""))));

/** guess: read in a chat, not said by the user or in the contacts. */
export type There = { zone: string; guess?: true };
/** From what is noted on the accounts of one person. Two cities in two zones: not known. */
export function thereOf(cities: readonly { text: string; sure: boolean }[]): There | undefined {
  const sure = cities.filter((c) => c.sure), found = (sure.length ? sure : cities).map((c) => zoneOf(c.text));
  return found.length > 0 && found[0] !== undefined && found.every((z) => z === found[0]) ? { zone: found[0], ...(sure.length ? {} : { guess: true as const }) } : undefined;
}
/** The city on one account, as the card shows it. */
export function cityOf(k: string, traits: readonly Trait[], notes: readonly ApartNote[], now: number): { text: string; sure: boolean }[] {
  const c = appOf(k) === "lark" ? cardOf(traits, k, now).city : undefined, n = c ? undefined : notes.find((x) => x.key === k && x.what === "city");
  return c ? [{ text: c.text, sure: c.sure }] : n ? [{ text: n.text, sure: n.by !== "read" }] : [];
}
export const thereIn = (db: Database, k: string, now: number): There | undefined => thereOf(cityOf(k, traitsIn(db), apart(db), now));

/** The clock there, "02:10", when it is night there and another time than here. */
export function nightThere(zone: string, at: number): string | undefined {
  const there = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at), h = Number(there.slice(0, 2)), d = new Date(at);
  const here = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  return there !== here && (h >= 22 || h < 8) ? there : undefined;
}
const night: Record<Locale, (clock: string, guess: boolean) => string> = {
  zh: (c, g) => (g ? "对方那边多半是夜里 " : "对方那边是夜里 ") + c + "。",
  en: (c, g) => "It is " + (g ? "probably " : "") + c + " at night where they are.",
  ja: (c, g) => "相手の現地時刻は" + (g ? "おそらく" : "") + "夜間の " + c + " です。",
  es: (c, g) => (g ? "Allí probablemente son las " : "Allí son las ") + c + ", de noche.",
};
export function nightText(db: Database, k: string, at: number, l: Locale, now: number): string {
  const t = thereIn(db, k, now), clock = t && nightThere(t.zone, at);
  return clock === undefined ? "" : night[l](clock, t!.guess === true);
}
