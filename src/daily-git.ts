// What was committed and merged on a day, for the daily report (daily.ts): only from the repositories on this Mac, without the
// network, and only what the user of that repository wrote. A commit that came in with a merge is told by that merge.
export interface Commit { at: number; text: string; /** Where it was merged to, "" where that is not said. */ merged?: string; /** The release it is in, if that was made by then. */ tag?: string }

interface Raw { hash: string; parents: string[]; at: number; mine: boolean; subject: string; body: string }
const MOST = 3;
/** What a list of commits, the newest first, comes to. */
export function sum(all: readonly Raw[], tags: readonly { name: string; at: string }[] = []): Commit[] {
  const by = new Map(all.map((c) => [c.hash, c])), told = new Set<string>(), out = new Map<string, Commit>();
  // The first release that has it. Tags come in the order they were made.
  const within = new Map<string, string>();
  for (const t of tags) for (const todo = [t.at]; todo.length > 0;) { const c = by.get(todo.pop()!); if (c && !within.has(c.hash)) { within.set(c.hash, t.name); todo.push(...c.parents); } }
  const tag = (c: Raw) => (within.has(c.hash) ? { tag: within.get(c.hash)! } : {});
  const put = (key: string, c: Commit) => { if (!out.has(key)) out.set(key, c); };
  for (const m of all) {
    if (m.parents.length < 2) continue;
    told.add(m.hash);
    const [, from = "", into = ""] = /^Merge (?:remote-tracking )?branch(?:es)? '([^']+)'(?:.*? into (\S+))?/.exec(m.subject) ?? [], pr = /^Merge pull request (#\d+) from \S+?\/(\S+)/.exec(m.subject);
    // The other way round: a branch that was brought up to date.
    if (!pr && /^(?:origin\/)?(?:main|master|develop|dev|test|release)$/.test(from)) continue;
    const seen = new Set<string>(), own: Raw[] = [], base = new Set<string>(), walk = (from: string, into: Set<string>, each?: (c: Raw) => void) => {
      for (const todo = [from]; todo.length > 0;) { const c = by.get(todo.pop()!); if (!c || into.has(c.hash) || base.has(c.hash)) continue; into.add(c.hash); each?.(c); todo.push(...c.parents); }
    };
    walk(m.parents[0]!, base);
    walk(m.parents[1]!, seen, (c) => { if (c.parents.length < 2) { told.add(c.hash); if (c.mine) own.push(c); } });
    if (!m.mine && own.length === 0) continue;
    const title = m.body.split("\n")[0]!.trim(), name = pr ? pr[2]! : from || m.subject, parts = own.map((c) => c.subject).filter((s) => s !== title);
    put("m " + (title || name) + " " + into, { at: m.at, merged: into, ...tag(m), text: [pr?.[1], title || name].filter(Boolean).join(" ") + (parts.length > 0 ? ": " + parts.slice(0, MOST).join("; ") + (parts.length > MOST ? " (+" + (parts.length - MOST) + ")" : "") : "") });
  }
  // The same change on two branches is one.
  for (const c of all) if (c.mine && !told.has(c.hash) && !/^(?:Merge|WIP on|index on|fixup!|squash!)/.test(c.subject)) put("c " + c.subject, { at: c.at, text: c.subject, ...tag(c) });
  return [...out.values()].sort((a, b) => a.at - b.at);
}
/** Undefined: no repository, or git did not answer. */
export async function commits(dir: string, from: number, to: number, signal: AbortSignal): Promise<Commit[] | undefined> {
  const git = async (...args: string[]) => {
    // Nothing that the repository's settings name is run, and nothing is fetched.
    const p = Bun.spawn(["git", "-C", dir, "-c", "core.fsmonitor=false", "-c", "log.showSignature=false", "--no-pager", ...args], { stdout: "pipe", stderr: "ignore", stdin: "ignore", timeout: 20_000, signal, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" } });
    const out = await new Response(p.stdout).text();
    return (await p.exited) === 0 ? out : undefined;
  };
  try {
    const me = (await git("config", "user.email"))?.trim(), name = (await git("config", "user.name"))?.trim();
    if (!me && !name) return undefined;
    const got = await git("log", "--branches", "--remotes", "--since=" + new Date(from).toISOString(), "--until=" + new Date(to - 1).toISOString(), "--max-count=3000", "--format=%H%x1f%P%x1f%ct%x1f%ae%x1f%an%x1f%s%x1f%b%x1e");
    const tags = (await git("for-each-ref", "refs/tags", "--sort=creatordate", "--format=%(creatordate:unix) %(objectname) %(*objectname) %(refname:short)")) ?? "";
    const made = tags.split("\n").flatMap((l) => { const [, at, hash, peeled, name] = /^(\d+) (\w+) (\w*) (.+)$/.exec(l) ?? []; return name && Number(at) * 1000 >= from && Number(at) * 1000 < to ? [{ name, at: peeled || hash! }] : []; });
    return got === undefined ? undefined : sum(got.split("\x1e").flatMap((x): Raw[] => {
      const [hash = "", parents = "", at = "", mail = "", who = "", subject = "", body = ""] = x.trimStart().split("\x1f");
      return subject === "" ? [] : [{ hash, parents: parents.split(" ").filter(Boolean), at: Number(at) * 1000, mine: mail === me || who === name, subject, body: body.trim() }];
    }), made);
  } catch { return undefined; } // no git here
}
