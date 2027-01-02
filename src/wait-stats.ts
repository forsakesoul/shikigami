// Daily counters only. The chat poll and the wait desk have independent lifetimes.
import type { Database } from "bun:sqlite";

interface Desk {
  db: Database;
  get<T>(key: string): T | undefined;
  set(key: string, value: unknown): void;
  wake(): { chatDays?: ChatDays };
}

const DAY = 86_400_000, KEY = "wait-days-v1";
const day = (at: number) => Math.floor(at / DAY);
type Days<T> = Record<number, T>;
const chat = () => ({ candidates: 0, merged: 0 });
const waits = () => ({ candidates: 0, allWaiting: 0, alreadyWaiting: 0, alreadyAnswered: 0, answers: 0, answerMs: 0 });
export type ChatDays = Days<ReturnType<typeof chat>>;
type WaitDay = ReturnType<typeof waits>;

function bucket<T>(days: Days<T>, at: number, empty: () => T): T {
  const d = day(at);
  if (!days[d]) {
    const last = Math.max(d, ...Object.keys(days).map(Number));
    for (const k of Object.keys(days)) if (+k < last - 14) delete days[+k];
    if (d < last - 14) return empty();
    days[d] = empty();
  }
  return days[d]!;
}

export function chatDay(state: { chatDays?: ChatDays }, at: number) {
  return bucket(state.chatDays ??= {}, at, chat);
}

// A poll with no event still establishes an observed day. Never backfill missed days.
export function countWait(desk: Desk, at: number, add?: (row: WaitDay) => void): void {
  if (!add && desk.get<Days<WaitDay>>(KEY)?.[day(at)]) return;
  desk.db.transaction(() => {
    const days = desk.get<Days<WaitDay>>(KEY) ?? {};
    const row = bucket(days, at, waits);
    add?.(row);
    desk.set(KEY, days);
  }).immediate();
}

// New counters start independently of legacy wait days. A question is not
// evidence that the board was polled, and a backlog is a gauge, never a sum.
const QUESTIONS = "wait-questions-v1";
const questions = () => ({ userQuestions: 0, explicitAgain: 0 });
type QuestionDay = ReturnType<typeof questions> & { readyUntold?: number };
export function recordWaitActivity(desk: Desk, at: number, event: { again: boolean } | { readyUntold: number }) {
  if ("readyUntold" in event && desk.get<Days<QuestionDay>>(QUESTIONS)?.[day(at)]?.readyUntold === event.readyUntold) return;
  desk.db.transaction(() => {
    const days = desk.get<Days<QuestionDay>>(QUESTIONS) ?? {};
    const row = bucket<QuestionDay>(days, at, questions);
    if ("again" in event) {
      row.userQuestions++;
      if (event.again) row.explicitAgain++;
    } else row.readyUntold = event.readyUntold;
    desk.set(QUESTIONS, days);
  }).immediate();
}

function total<K extends string>(days: Days<Record<K, number>>, start: number, empty: () => Record<K, number>) {
  const sum = empty(), keys = Object.keys(sum) as K[];
  let observedDays = 0;
  for (let d = start; d < start + 7; d++) {
    const row = days[d];
    if (!row || !keys.every(k => Number.isSafeInteger(row[k]) && row[k] >= 0)) continue;
    observedDays++;
    for (const k of keys) sum[k] += row[k];
  }
  return { observedDays, counts: observedDays === 7 ? sum : null };
}

const date = (d: number) => new Date(d * DAY).toISOString().slice(0, 10);
export function weekly(desk: Desk, at: number) {
  const chats = desk.wake().chatDays ?? {}, records = desk.get<Days<WaitDay>>(KEY) ?? {};
  const activity = desk.get<Days<QuestionDay>>(QUESTIONS) ?? {};
  function week(start: number) {
    const batch = total(chats, start, chat), board = total(records, start, waits);
    const asks = total<keyof ReturnType<typeof questions>>(activity, start, questions);
    const pending = activity[start + 6]?.readyUntold;
    const c = batch.counts, w = board.counts;
    return {
      from: date(start), until: date(start + 7),
      observedDays: { chat: batch.observedDays, wait: board.observedDays },
      questionDays: asks.observedDays,
      metrics: {
        userQuestions: asks.counts?.userQuestions ?? null,
        explicitAgain: asks.counts?.explicitAgain ?? null,
        readyUntold: asks.counts && pending !== undefined && Number.isSafeInteger(pending) && pending >= 0 ? pending : null,
        chatCandidates: c?.candidates ?? null, merged: c?.merged ?? null,
        restoreCandidates: w?.candidates ?? null, allWaiting: w?.allWaiting ?? null,
        alreadyWaiting: w?.alreadyWaiting ?? null, alreadyAnswered: w?.alreadyAnswered ?? null,
        answers: w?.answers ?? null, meanAnswerMs: w?.answers ? w.answerMs / w.answers : null,
        actualEmptyWakes: null,
      },
    };
  }
  const previous = week(day(at) - 14), recent = week(day(at) - 7);
  const delta = Object.fromEntries(Object.entries(recent.metrics).map(([key, value]) => {
    const before = previous.metrics[key as keyof typeof previous.metrics];
    return [key, value === null || before === null ? null : value - before];
  }));
  return { timezone: "UTC", previous, recent, delta };
}
