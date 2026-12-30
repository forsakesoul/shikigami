// Where a front desk hears people and answers them. The desk itself (desk.ts) knows no chat app: another one joins by this.

/** One message that is meant for the desk. All of it was written by strangers. */
export interface Heard {
  group: string; id: string; at: number;
  who: string; name: string; text: string;
  /** Not a text: a picture, a file … What was written with it is in text. */
  kind?: string;
  /** The topic of a group that has some. */
  thread?: string;
  /** It answers this message of the desk. */
  under?: string;
  /** It points to a message of somebody else, who did not write to the desk. That one is not read. */
  beside?: true;
}
export type News =
  | { heard: Heard }
  /** all: the app hands every message of this group to the desk, not only those for it. */
  | { group: { id: string; name: string; all?: boolean } }
  | { left: string }
  | { moved: { from: string; to: string } };
/** key: no longer valid. taken: another program listens with it. line: not reached. slow: too many requests. no: refused. unsure: it may have gone out. */
export type Why = "key" | "taken" | "line" | "slow" | "no" | "unsure";
/** Carries no text of the app's: that could name the address, and with it the key. */
export class ChannelError extends Error { constructor(readonly why: Why, readonly waitMs = 0) { super("The front desk's channel: " + why); } }
export interface Channel {
  /** Whose desk it is there, and after the last colon which key it has. Another desk starts empty. */
  account: string;
  /** What came since the mark. The caller has saved it before it asks with the next mark, so nothing is lost in between. */
  news(mark: number | undefined, signal: AbortSignal): Promise<{ news: News[]; mark?: number }>;
  /** Gives the ID of what was sent. */
  send(group: string, text: string, to: { id: string; thread?: string }): Promise<string>;
  takeBack(group: string, id: string): Promise<void>;
}
