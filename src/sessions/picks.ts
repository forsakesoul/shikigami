// The choices a session ends its turn with: "1. By page  2. By cursor". The app shows them as buttons.
const MOST = 6, LONG = 80;
const ITEM = /^\s{0,3}(?:[-*]\s+)?(?:\*\*)?[（(]?(\d|[A-Fa-f])(?:[.．、)）:：]|\*\*)\s*(\S.*)$/;
/** Something is asked, and not only listed. */
const ASKS = /[?？]|选|挑|哪|还是|\b(?:which|choose|pick|prefer|either|option)\b|どれ|どちら|選|\b(?:elige|elegir|escoge|cuál|prefieres|opción)\b/iu;
const bare = (s: string) => s.replace(/\*\*|__|`/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
const cut = (s: string) => { const c = [...s]; return c.length > LONG ? c.slice(0, LONG - 1).join("").trimEnd() + "…" : s; };

/** From the whole text of a turn. Empty when its last list is no question: a report of what was done is numbered too. */
export function picksIn(said: string): string[] {
  const all = said.replace(/```[\s\S]*?(?:```|$)/g, "").split("\n"), status = all.filter((l) => l.startsWith("[ocs-status:")).at(-1) ?? "";
  const lines = all.filter((l) => !l.startsWith("[ocs-status:"));
  while (lines.length > 0 && lines.at(-1)!.trim() === "") lines.pop();
  let i = lines.length - 1;
  const after: string[] = [];
  // One short sentence may stand below it.
  if (i >= 0 && !ITEM.test(lines[i]!) && !/^\s{2,}\S/.test(lines[i]!)) { if (lines[i]!.length > 120) return []; after.push(lines[i]!); i--; }
  const found: { mark: string; text: string }[] = [];
  for (; i >= 0; i--) {
    const l = lines[i]!, m = ITEM.exec(l);
    if (m) { found.unshift({ mark: m[1]!.toUpperCase(), text: bare(m[2]!) }); if (/^[1A]$/i.test(m[1]!)) { i--; break; } }
    else if (l.trim() !== "" && !/^\s{2,}\S/.test(l)) return []; // what belongs to an item is set in
  }
  if (found.length < 2 || found.length > MOST) return [];
  const from = found[0]!.mark === "A" ? "ABCDEF" : "123456";
  if (found.some((x, n) => x.mark !== from[n] || x.text === "")) return [];
  while (i >= 0 && lines[i]!.trim() === "") i--;
  if (![status.replace(/^\[[^\]]*\]/, ""), ...after, i >= 0 ? lines[i]! : ""].some((x) => ASKS.test(x))) return [];
  return found.map((x) => cut(x.mark + ". " + x.text));
}
