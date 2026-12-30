// What the service and the window that connects a chat app say to each other.
/** What came of a step, and which one is next: the window sends `next` back once the user did what this one asks. All its words come from here. */
export interface Step {
  done: boolean; live?: boolean; text: string;
  /** "scan" and "wait" are asked again every two seconds, "again" is a button. With any other name the user agrees, or fills in what `ask` lists: that comes back one a line. */
  next?: string;
  /** What went wrong. The step stays as it is. */
  wrong?: string;
  /** To be scanned. May be another one each time. */
  qr?: string;
  ask?: { label: string; secret?: boolean }[];
  link?: { url: string; label: string };
}
