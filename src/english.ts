// Does an English message read as if an assistant wrote it? Chinese has a program for this (stop-slop); here it is a short
// list of phrases, no program. A phrase is on it only if people hardly type it: each was counted in 11,000 lines of
// messenger chat and 2,000 comments on GitHub from before ChatGPT, and hits fewer than 1 in 1,000 of either. Left out on
// that count: "feel free to", "hope this helps", "good question", "Sure!", lists, words like "robust". People write those
// themselves, and a false alarm stops a real answer.
//
// "As an AI …" is not here on purpose: whoever is asked whether an AI is writing must not be pushed to hide it (mark.ts).
//
// Another language can have a list of its own here, once its phrases are counted in what people wrote.
type Rule = { id: string; re: RegExp; advice: string };
const RULES: Rule[] = [
  { id: "EN1", advice: "do not grade the question, answer it",
    re: /(?:^|[.!?\n]\s*)(?:(?:that(?:['’]s| is)|what) an? |an )?(?:great|excellent|fantastic|wonderful|brilliant) (?:question|observation)\b/i },
  { id: "EN2", advice: "nobody offers their service to a colleague: do it, or say what you will do",
    re: /\bI(?:['’]d| would| am|['’]m) (?:be )?(?:more than )?(?:happy|glad|delighted|pleased) to (?:help|assist)\b|\bhow (?:can|may) I (?:assist you|help you today)\b|\bis there anything else I can (?:help|assist)\b/i },
  { id: "EN3", advice: "leave the greeting out and start with the matter",
    re: /\b(?:message|email|note) finds you well\b/i },
  { id: "EN4", advice: "a plain yes or ok is enough, or nothing",
    re: /^(?:certainly|absolutely)! \S+(?: \S+){2,}/i },
  { id: "EN5", advice: "say the thing itself, without announcing that it matters",
    re: /\bit(?:['’]s| is) (?:also )?(?:important|worth|crucial|essential) (?:to (?:note|remember|mention|keep in mind)|noting|mentioning)\b/i },
  { id: "EN6", advice: "this is how a help desk talks: say what happened and what is done about it",
    re: /\bI (?:completely |totally |fully )?understand your (?:frustration|concerns?)\b|\bthank you for (?:bringing this to (?:my|our) attention|your (?:patience and )?understanding)\b|\brest assured\b/i },
  { id: "EN7", advice: "a chat has no lists with bold headings: write a sentence or two",
    re: /^\s*(?:[-*•]|\d+[.)])\s+(?:\*\*[^*\n]+\*\*\s*[:–—-]|\*\*[^*\n]+:\*\*)/m },
];
/** Without what the writer only quotes. */
const own = (text: string): string => text.replace(/```[\s\S]*?```|`[^`\n]*`|^>.*$|“[^”]*”|"[^"\n]*"/gm, " ").trim();
/** Enough to say that a text was looked at, not to tell languages apart. */
export const isEnglish = (text: string): boolean => !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(own(text)) && /\b(?:the|is|are|was|to|and|you|it|i|we|not|can|will|this|that|for|of)\b/i.test(own(text));
/** Every phrase that gives it away, with what to do instead. Text in another language has none. */
export function englishHits(text: string): string[] {
  const x = own(text);
  return RULES.flatMap(({ id, re, advice }) => { const hit = re.exec(x); return hit ? ["· " + id + " “" + hit[0].replace(/^[.!?\s]+/, "").slice(0, 60) + "”: " + advice] : []; });
}
