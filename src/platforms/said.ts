// What a message does, by its words alone: src/things.ts keeps by it whose turn it is.
import { asks } from "./urgent.ts";
import { commitmentHits } from "./lark/commitment.ts";
import { kindsOf, stalls } from "./lark/holding.ts";
import { requestHits } from "./lark/request.ts";
export { asks };

/** Of a message that we send: it asks them something, or it promises something that is still to be done ("I'll check"). */
export const aimOf = (text: string): "asks" | "owes" | undefined =>
  /[?？¿]/.test(text) || requestHits(text).length > 0 ? "asks" : commitmentHits(text).length > 0 || stalls(text) || kindsOf(text).includes("later") ? "owes" : undefined;
/** Only "ok", "got it" or "thanks": there is nothing to answer. */
export const nods = (text: string): boolean => { const kinds = kindsOf(text); return kinds.length > 0 && kinds.every((k) => k === "nod" || k === "heard"); };
