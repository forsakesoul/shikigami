// A copy to take along, as one file: always with a password, which is kept nowhere. What is in it and how it goes back is
// platforms/oncall-backup.ts. scrypt makes the key, AES-256-GCM encrypts, and nothing of the content can be read without it.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { chmodSync, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";

/** rows: of a desk, only what is on the list. data: base64. from: which computer it is of, by a number that says nothing else. */
/** Somebody in Lark: their ID in the app of that computer, and the direct chat with them, by which they are known again. */
export interface Colleague { id: string; chat: string; name: string }
/** self: the chat that the user has with themselves in Lark, by which they are known again. all: how many there are that something is noted about. */
export interface Content { self?: string; people?: Colleague[]; all?: number; at: number; version: string; from: string; desks: { file: string; rows: [string, string][] }[]; files: { file: string; data: string }[]; missed: string[] }
/** format: no such file. password: that is wrong, or the file was damaged; nobody can tell which. newer: a format that is not known here. */
export type BadFile = "format" | "password" | "newer";
export class FileTrouble extends Error { constructor(public why: BadFile) { super("backup file: " + why); } }

export const LEAST = 8;
const MAGIC = Buffer.from("shikigami-backup"), FORMAT = 1, SALT = 16, IV = 12, TAG = 16, HEAD = MAGIC.length + 1 + SALT + IV, MOST = 512 * 1024 * 1024;
const keyOf = (password: string, salt: Uint8Array): Buffer => scryptSync(password.normalize("NFC"), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });

export function seal(c: Content, password: string): Buffer {
  const salt = randomBytes(SALT), iv = randomBytes(IV), head = Buffer.concat([MAGIC, Buffer.from([FORMAT]), salt, iv]);
  const to = createCipheriv("aes-256-gcm", keyOf(password, salt), iv);
  to.setAAD(head);
  return Buffer.concat([head, to.update(gzipSync(Buffer.from(JSON.stringify(c)))), to.final(), to.getAuthTag()]);
}
export function unseal(b: Buffer, password: string): Content {
  if (b.length < HEAD + TAG || !b.subarray(0, MAGIC.length).equals(MAGIC)) throw new FileTrouble("format");
  if (b[MAGIC.length] !== FORMAT) throw new FileTrouble("newer");
  const head = b.subarray(0, HEAD), at = MAGIC.length + 1;
  let plain: Buffer;
  try {
    const from = createDecipheriv("aes-256-gcm", keyOf(password, head.subarray(at, at + SALT)), head.subarray(at + SALT));
    from.setAAD(head);
    from.setAuthTag(b.subarray(b.length - TAG));
    plain = Buffer.concat([from.update(b.subarray(HEAD, b.length - TAG)), from.final()]);
  } catch { throw new FileTrouble("password"); }
  try {
    const c = JSON.parse(gunzipSync(plain, { maxOutputLength: MOST }).toString()) as Content;
    if (!Number.isFinite(c.at) || typeof c.version !== "string" || typeof c.from !== "string" || ![c.desks, c.files, c.missed].every(Array.isArray)) throw Error();
    return c;
  } catch { throw new FileTrouble("format"); }
}
/** Written beside and read again before it takes the name: a file that cannot be opened is none. */
export function writeSealed(path: string, c: Content, password: string): void {
  const part = path + "." + process.pid + ".part";
  try {
    writeFileSync(part, seal(c, password), { mode: 0o600 });
    chmodSync(part, 0o600);
    unseal(readFileSync(part), password);
    renameSync(part, path);
  } catch (e) { rmSync(part, { force: true }); throw e; }
}
export function readSealed(path: string, password: string): Content {
  if (!existsSync(path) || !statSync(path).isFile() || statSync(path).size > MOST) throw new FileTrouble("format");
  return unseal(readFileSync(path), password);
}
