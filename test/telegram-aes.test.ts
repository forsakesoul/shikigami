// packages/aes stands in for a package of telegram's. Checked against published vectors, and through telegram itself.
import { expect, test } from "bun:test";
import { createCipheriv, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
const root = join(import.meta.dir, ".."), need = createRequire(join(root, "package.json")), within = createRequire(need.resolve("telegram"));
const aes = within("@cryptography/aes"), { IGE } = need("telegram/crypto/IGE.js"), { CTR } = need("telegram/crypto/crypto.js");
const hex = (s: string) => Buffer.from(s, "hex");
const words = (b: Buffer) => Uint32Array.from({ length: b.length / 4 }, (_, i) => b.readUInt32BE(i * 4));
/** IGE as it is defined, one block after the other. */
const defined = (key: Buffer, iv: Buffer, p: Buffer) => {
  const out: Buffer[] = [], xor = (a: Buffer, b: Buffer) => Buffer.from(a.map((x, i) => x ^ b[i]!));
  let c = iv.subarray(0, 16), before = iv.subarray(16);
  for (let i = 0; i < p.length; i += 16) {
    const now = p.subarray(i, i + 16), e = createCipheriv("aes-256-ecb", key, null).setAutoPadding(false);
    c = xor(e.update(xor(now, c)), before); before = now; out.push(c);
  }
  return Buffer.concat(out);
};

test("telegram gets ours", () => {
  expect(JSON.parse(readFileSync(within.resolve("@cryptography/aes").replace(/index\.cjs$/, "package.json"), "utf8"))).toMatchObject({ license: "MIT", private: true });
});
test("a block, with the vectors of FIPS 197", () => {
  for (const [key, c] of [["000102030405060708090a0b0c0d0e0f", "69c4e0d86a7b0430d8cdb78070b4c55a"], ["000102030405060708090a0b0c0d0e0f1011121314151617", "dda97ca4864cdfe06eaf70a0ec0d7191"], ["000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f", "8ea2b7ca516745bfeafc49904b496089"]]) {
    const p = words(hex("00112233445566778899aabbccddeeff")), one = new aes.default(words(hex(key!)));
    expect(one.encrypt(p)).toEqual(words(hex(c!)));
    expect(one.decrypt(one.encrypt(p))).toEqual(p);
  }
});
test("IGE, with the vectors of OpenSSL (test/igetest.c)", () => {
  for (const [key, iv, p, c] of [
    ["000102030405060708090a0b0c0d0e0f", "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f", "00".repeat(32), "1a8519a6557be652e9da8e43da4ef4453cf456b4ca488aa383c79c98b34797cb"],
    ["5468697320697320616e20696d706c65", "6d656e746174696f6e206f6620494745206d6f646520666f72204f70656e5353", "99706487a1cde613bc6de0b6f24b1c7aa448c8b9c3403e3467a8cad89340f53b", "4c2e204c6574277320686f70652042656e20676f74206974207269676874210a"],
  ] as const) {
    const ige = new IGE(hex(key), hex(iv));
    expect(ige.encryptIge(hex(p)).toString("hex")).toBe(c);
    expect(ige.decryptIge(hex(c)).toString("hex")).toBe(p);
  }
});
test("IGE with keys of 256 bits, of many lengths, as it is defined; each call begins anew", () => {
  for (let n = 0; n <= 40; n++) {
    const key = randomBytes(32), iv = randomBytes(32), p = randomBytes(n * 16), ige = new IGE(key, iv), c = ige.encryptIge(p);
    expect(c.equals(defined(key, iv, p))).toBe(true);
    expect(ige.decryptIge(c).equals(p)).toBe(true);
    expect(ige.encryptIge(p).equals(c)).toBe(true);
  }
});
test("what was given is not changed, and may be a part of something larger", () => {
  const all = randomBytes(96), was = Buffer.from(all), part = all.subarray(24, 72), key = randomBytes(32), iv = randomBytes(32), k = Buffer.from(key), v = Buffer.from(iv), ige = new IGE(key, iv);
  const c = ige.encryptIge(part);
  ige.decryptIge(part);
  expect([all.equals(was), key.equals(k), iv.equals(v)]).toEqual([true, true, true]);
  key.fill(0); iv.fill(0);
  expect(ige.encryptIge(part).equals(c)).toBe(true);
});
test("nothing stays nothing, a wrong length is refused, and what is left over after the last block is not read", () => {
  const ige = new aes.IGE(randomBytes(32), randomBytes(32));
  expect([ige.encrypt(Buffer.alloc(0)).length, ige.decrypt(Buffer.alloc(0)).length]).toEqual([0, 0]);
  for (const n of [1, 15, 17, 31]) expect(() => ige.encrypt(randomBytes(n))).toThrow(/whole blocks/);
  // A message from the network that was cut: telegram's own checksum refuses it, so its whole blocks are read as before.
  const sent = randomBytes(48);
  for (const n of [1, 15, 17, 31, 47]) expect(ige.decrypt(sent.subarray(0, n))).toEqual(ige.decrypt(sent.subarray(0, n - n % 16)));
  for (const n of [0, 15, 31, 33]) expect(() => new aes.IGE(randomBytes(n), randomBytes(32))).toThrow(/AES key/);
  for (const n of [0, 16, 31]) expect(() => new aes.IGE(randomBytes(32), randomBytes(n))).toThrow(/initial vector/);
  // telegram fills up what it encrypts.
  expect(new IGE(randomBytes(32), randomBytes(32)).encryptIge(randomBytes(20)).length).toBe(32);
});
test("telegram's stream, piece by piece, is AES-256-CTR", () => {
  const key = randomBytes(32), iv = Buffer.concat([randomBytes(14), hex("fffe")]), p = randomBytes(200), ctr = new CTR(key, Buffer.from(iv));
  const c = Buffer.concat([p.subarray(0, 7), p.subarray(7, 64), p.subarray(64)].map((x) => ctr.encrypt(x)));
  expect(c.equals(createCipheriv("aes-256-ctr", key, iv).update(p))).toBe(true);
});
