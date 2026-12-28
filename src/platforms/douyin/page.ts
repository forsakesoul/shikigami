// What runs in the creator site of Douyin, in the user's own Chrome. It asks with GET for what the site's own pages ask for, and
// finds the box in which a reply is typed. Nothing here sends: a reply goes out with a click on the page's own button (send.ts).
// Field names read from the site on 2026-12-28.

export const HOME = "https://creator.douyin.com/creator-micro/home";
/** The comments of one work. */
export const commentsOf = (work: string): string => "https://creator.douyin.com/creator-micro/interactive/comment?item_id=" + encodeURIComponent(work);

/** `get`: one request, as {v} or {error}. */
export const GET = `const get = async (path, params) => {
  const r = await fetch(path + '?' + new URLSearchParams({ aid: '2906', ...params }), { credentials: 'include', headers: { 'agw-js-conv': 'str' } });
  if (r.headers.get('x-vc-bdturing-parameters')) return { error: 'challenge' };
  if (r.status === 401) return { error: 'signed_out' };
  if (r.status === 429) return { error: 'limited' };
  if (!r.ok) return { error: 'http' };
  let v;
  try { v = JSON.parse(await r.text()); } catch { return { error: 'shape' }; }
  return v.status_code === 0 ? { v } : { error: v.status_code === 8 ? 'signed_out' : 'http' };
};`;
const RECENT = "app_id: '2906', device_platform: 'webapp', channel_id: '618'";
/** `who`: whose session this is. `rest`: a pause between two requests. */
const COMMON = GET + `
const rest = () => new Promise((r) => setTimeout(r, 1200 + Math.random() * 1300));
const who = async () => {
  const r = await get('/web/api/media/user/info/', {});
  if (r.error) return r;
  const u = r.v.user;
  if (!u || !u.uid || String(u.uid) === '0') return { error: 'signed_out' };
  return { me: { uid: String(u.uid), name: u.nickname, handle: u.unique_id || u.short_id || '' } };
};
// Works of the last 30 days have other lists than older ones.
const comments = (w, cursor) => w.recent
  ? get('/web/api/third_party/aweme/api/comment/read/aweme/v1/web/comment/list/select/', { aweme_id: w.plain, cursor, count: '10', comment_select_options: '0', sort_options: '0', ${RECENT} })
  : get('/aweme/v1/creator/comment/list', { item_id: w.item, cursor, count: '10', sort: 'TIME' });
const replies = (w, id, cursor) => w.recent
  ? get('/web/api/third_party/aweme/api/comment/read/aweme/v1/web/comment/list/reply/', { comment_id: id, item_id: w.plain, cursor, count: '10', ${RECENT} })
  : get('/aweme/v1/creator/comment/reply/list', { comment_id: id, cursor, count: '10', sort: 'TIME' });
const face = (l) => (Array.isArray(l) ? l.find((x) => /\\.jpe?g/.test(x)) || l[0] : l) || '';
const row = (w, c, me) => w.recent
  ? { face: face(((c.user || {}).avatar_thumb || {}).url_list), id: c.cid, at: Number(c.create_time) * 1000, from: (c.user || {}).nickname, by: String((c.user || {}).uid || ''), text: c.text, answers: Number(c.reply_comment_total || c.comment_reply_total || 0),
      mine: String((c.user || {}).uid) === me.uid || c.label_type === 1 || c.label_text === '作者', under: (c.reply_comment || []) }
  : { face: face((c.user_info || {}).avatar_url), id: c.comment_id, at: Number(c.create_time) * 1000, from: (c.user_info || {}).screen_name, by: String((c.user_info || {}).user_id || ''), text: c.text, answers: Number(c.reply_count || 0), mine: c.is_author === true, under: [] };
const rows = (w, v, me) => {
  const l = w.recent ? v.comments : v.comment_info_list;
  return Array.isArray(l) ? l.map((c) => row(w, c, me)) : l === undefined || l === null ? [] : null;
};
const answers = async (w, id, me, pages) => {
  const all = [];
  for (let i = 0, cursor = '0'; i < pages; i++) {
    if (i > 0) await rest();
    const r = await replies(w, id, cursor);
    if (r.error) return r;
    const l = rows(w, r.v, me);
    if (l === null) return { error: 'shape' };
    all.push(...l);
    if (!r.v.has_more) break;
    cursor = String(r.v.cursor);
  }
  return { all };
};`;
const script = (args: unknown, body: string): string => "(async () => {\nconst a = " + JSON.stringify(args) + ";\n" + COMMON + "\n" + body + "\n})()";

/** {me} or {error}. */
export const whoScript = (): string => script({}, "return await who();");

export interface LookArgs {
  /** Who has to be signed in. */
  uid: string;
  /** What is older is history. */
  since: number;
  /** Works read before: how many comments they had, and when the newest of these was written. */
  works: Record<string, { count: number; at: number }>;
}
/** Works read in one look, and pages of comments of each. */
export const WORKS = 5, PAGES = 5;
/** New comments whose replies are looked through for one by the user. */
const ANSWERS = 5;

/** New comments below the newest 20 works: {me, works, comments, left} or {error}. Only works whose number of comments changed are read. */
export const lookScript = (args: LookArgs): string => script(args, `const w = await who();
if (w.error) return w;
if (w.me.uid !== a.uid) return { error: 'other_account' };
await rest();
const list = await get('/aweme/v1/creator/item/list', { cursor: '0', count: '20' });
if (list.error) return list;
const items = list.v.item_info_list || (Number(list.v.total_count) === 0 ? [] : null);
if (!Array.isArray(items)) return { error: 'shape' };
const changed = items.filter((x) => Number(x.comment_count) !== (a.works[x.item_id_plain] || { count: 0 }).count);
const works = {}, found = [];
let asked = 0;
for (const x of changed.slice(0, ${WORKS})) {
  const d = String(x.create_time).match(/(\\d{4})\\D+(\\d{1,2})\\D+(\\d{1,2})/);
  const work = { item: x.item_id, plain: x.item_id_plain, recent: !!d && Date.now() - new Date(+d[1], d[2] - 1, +d[3]).getTime() <= 30 * 864e5 };
  const before = a.works[work.plain], since = Math.max(a.since, before ? before.at : 0);
  let newest = before ? before.at : 0;
  for (let i = 0, cursor = '0'; i < ${PAGES}; i++) {
    await rest();
    const r = await comments(work, cursor);
    if (r.error) return r;
    const l = rows(work, r.v, w.me);
    if (l === null) return { error: 'shape' };
    for (const c of l) {
      newest = Math.max(newest, c.at || 0);
      if (c.mine || !c.id || !(c.at >= since)) continue;
      let answered = c.under.some((u) => row(work, u, w.me).mine);
      if (!answered && c.answers > 0 && asked < ${ANSWERS}) {
        asked++;
        await rest();
        const under = await answers(work, c.id, w.me, 1);
        if (under.error) return under;
        answered = under.all.some((u) => u.mine);
      }
      found.push({ id: c.id, item: work.item, plain: work.plain, recent: work.recent, title: x.title, from: c.from, by: c.by, face: c.face, text: c.text, at: c.at, answered });
    }
    if (!r.v.has_more || l.some((c) => c.at < since)) break;
    cursor = String(r.v.cursor);
  }
  works[work.plain] = { count: Number(x.comment_count), at: newest };
}
return { me: w.me, works, comments: found, left: Math.max(0, changed.length - ${WORKS}) };`);

export interface Place { id: string; item: string; plain: string; recent: boolean }
/** What the user answered to a comment so far: {me, mine: [text]} or {error}. */
export const answersScript = (uid: string, c: Place): string => script({ uid, id: c.id, item: c.item, plain: c.plain, recent: c.recent }, `const w = await who();
if (w.error) return w;
if (w.me.uid !== a.uid) return { error: 'other_account' };
const r = await answers(a, a.id, w.me, 5);
return r.error ? r : { me: w.me, mine: r.all.filter((x) => x.mine).map((x) => String(x.text)) };`);

// ---- the reply box ----

export const MARK = "data-shikigami";
const inComment = (id: string, body: string): string => `(() => {
const el = document.querySelector('[data-comment-id="' + CSS.escape(${JSON.stringify(id)}) + '"]');
const plain = (s) => String(s || '').replace(/[\\s\\p{Cf}]+/gu, '');
const mark = (e, as) => { document.querySelectorAll('[${MARK}="' + as + '"]').forEach((x) => x.removeAttribute('${MARK}')); e.setAttribute('${MARK}', as); };
const named = (name) => [...el.querySelectorAll('button')].filter((b) => plain(b.textContent) === name);
const boxes = () => [...el.querySelectorAll('[contenteditable="true"]')];
${body}
})()`;
/** Finds the comment and its reply button: {found, same, button}. Scrolls on while it is not there. */
export const findScript = (id: string, text: string): string => inComment(id, `if (!el) { window.scrollTo(0, document.body.scrollHeight); return { found: false }; }
const has = plain(el.textContent);
// Emoji such as [smile] are pictures on the page.
const same = ${JSON.stringify(text.replace(/…$/, ""))}.split(/\\[[^\\[\\]]{1,12}\\]/).every((part) => has.includes(plain(part)));
// The replies below it have buttons too, and are elements of their own.
const b = named('回复').filter((b) => { const r = b.closest('[data-comment-reply]'); return b.closest('[data-comment-id]') === el && (!r || r.contains(el)); });
if (b.length !== 1) return { found: true, same, button: false };
b[0].scrollIntoView({ block: 'center' });
mark(b[0], 'reply');
return { found: true, same, button: true };`);
/** Is there exactly one box, and empty? */
export const boxScript = (id: string): string => inComment(id, `if (!el || boxes().length !== 1) return { box: false };
mark(boxes()[0], 'box');
return { box: true, empty: plain(boxes()[0].textContent) === '' };`);
/** Does the box hold just this text, and can it be sent? */
export const filledScript = (id: string, text: string): string => inComment(id, `if (!el || boxes().length !== 1) return { ok: false };
const b = named('发送');
if (b.length !== 1 || b[0].disabled || plain(boxes()[0].innerText) !== plain(${JSON.stringify(text)})) return { ok: false };
mark(b[0], 'send');
return { ok: true };`);
