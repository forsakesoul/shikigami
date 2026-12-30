// A program of somebody else's, from a package of one version whose checksum is written down here.
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

export interface Package { url: string; sha256: string; /** Where the program is in it. */ inside: string; mostBytes: number; /** Answers that mean that this version is not offered any more. */ gone: readonly number[] }
/** Puts the program into `dir`. Nothing is unpacked, run or kept before the checksum fits. */
export async function fetchTool(p: Package, dir: string, deps: { fetch: typeof fetch; unpack(archive: string, dir: string): boolean }, works: (bin: string) => boolean = () => true): Promise<{ bin: string } | { lacks: "download" | "gone" | "checksum" | "broken" }> {
  let body: Uint8Array;
  try {
    const r = await deps.fetch(p.url, { signal: AbortSignal.timeout(400_000) });
    if (p.gone.includes(r.status)) return { lacks: "gone" };
    if (!r.ok || Number(r.headers.get("content-length") ?? 0) > p.mostBytes) return { lacks: "download" };
    body = new Uint8Array(await r.arrayBuffer());
  } catch { return { lacks: "download" }; }
  if (createHash("sha256").update(body).digest("hex") !== p.sha256) return { lacks: "checksum" };
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = mkdtempSync(join(dir, "new-"));
  try {
    const archive = join(tmp, "package.tar.gz"), out = join(tmp, "out"), bin = join(out, p.inside), to = join(dir, basename(p.inside));
    mkdirSync(out);
    writeFileSync(archive, body, { mode: 0o600 });
    if (!deps.unpack(archive, out) || !existsSync(bin)) return { lacks: "broken" };
    chmodSync(bin, 0o755);
    if (!works(bin)) return { lacks: "broken" };
    renameSync(bin, to);
    return { bin: to };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
