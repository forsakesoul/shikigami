"use strict";
// The AES that the package "telegram" asks for, in place of @cryptography/aes, which names the GPL as its licence. Written
// from how telegram calls it (its crypto/IGE.js and crypto/crypto.js) and from the definition of the IGE mode:
//   c[i] = E(p[i] ^ c[i-1]) ^ p[i-1], and the initial vector is c[-1] followed by p[-1].
// The blocks themselves are done by node:crypto. Words are 32 bits, the first byte highest.
Object.defineProperty(exports, "__esModule", { value: true });
const { createCipheriv, createDecipheriv } = require("node:crypto");

const BLOCK = 16;
function bytes(x, what) {
  if (x instanceof Uint32Array) {
    const out = Buffer.allocUnsafe(x.length * 4);
    for (let i = 0; i < x.length; i++) out.writeUInt32BE(x[i], i * 4);
    return out;
  }
  if (x instanceof ArrayBuffer) return Buffer.from(x);
  if (x instanceof Uint8Array) return Buffer.from(x.buffer, x.byteOffset, x.byteLength);
  throw new TypeError("AES " + what + " must be bytes or 32-bit words");
}
function words(b) {
  const out = new Uint32Array(b.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = b.readUInt32BE(i * 4);
  return out;
}
function keyOf(key) {
  const k = bytes(key, "key");
  if (![16, 24, 32].includes(k.length)) throw new RangeError("AES key must be 16, 24 or 32 bytes, not " + k.length);
  return Buffer.from(k); // the caller may use its memory again
}
function whole(data) {
  const b = bytes(data, "data");
  if (b.length % BLOCK !== 0) throw new RangeError("AES data must be whole blocks of 16 bytes, not " + b.length);
  return b;
}
const plain = (make, mode, key, iv) => make("aes-" + key.length * 8 + "-" + mode, key, iv).setAutoPadding(false);

/** Single blocks, one after the other, without a mode. */
class AES {
  constructor(key) { this.key = keyOf(key); }
  // Kept for the next block: telegram's stream asks for one at a time.
  encrypt(data) { return words((this.to ??= plain(createCipheriv, "ecb", this.key, null)).update(whole(data))); }
  decrypt(data) { return words((this.from ??= plain(createDecipheriv, "ecb", this.key, null)).update(whole(data))); }
}

/** Every call begins at the initial vector: telegram decrypts and encrypts with the same one while it signs in. */
class IGE {
  constructor(key, iv) {
    const v = bytes(iv, "initial vector");
    if (v.length !== 2 * BLOCK) throw new RangeError("The initial vector of IGE must be 32 bytes, not " + v.length);
    this.key = keyOf(key);
    this.iv = Buffer.from(v);
  }
  encrypt(data) {
    const p = whole(data), n = p.length;
    if (n === 0) return new Uint32Array(0);
    // y[i] = c[i] ^ p[i-1] is CBC over p[i] ^ p[i-2], so all blocks go to node:crypto at once.
    const x = Buffer.from(p);
    for (let i = BLOCK; i < Math.min(n, 2 * BLOCK); i++) x[i] = p[i] ^ this.iv[i];
    for (let i = 2 * BLOCK; i < n; i++) x[i] = p[i] ^ p[i - 2 * BLOCK];
    const c = plain(createCipheriv, "cbc", this.key, this.iv.subarray(0, BLOCK)).update(x);
    for (let i = 0; i < BLOCK; i++) c[i] ^= this.iv[BLOCK + i];
    for (let i = BLOCK; i < n; i++) c[i] ^= p[i - BLOCK];
    return words(c);
  }
  decrypt(data) {
    // What is left over after the last whole block is dropped: telegram compares a checksum of the rest, and ignores a
    // message that does not fit. An error here would have it connect anew.
    const sent = bytes(data, "data"), c = sent.subarray(0, sent.length - sent.length % BLOCK), n = c.length, p = Buffer.allocUnsafe(n), step = Buffer.allocUnsafe(BLOCK), blocks = plain(createDecipheriv, "ecb", this.key, null);
    // Each block needs the one before it in the clear, so they go one by one.
    for (let at = 0; at < n; at += BLOCK) {
      for (let i = 0; i < BLOCK; i++) step[i] = c[at + i] ^ (at === 0 ? this.iv[BLOCK + i] : p[at - BLOCK + i]);
      const out = blocks.update(step);
      for (let i = 0; i < BLOCK; i++) p[at + i] = out[i] ^ (at === 0 ? this.iv[i] : c[at - BLOCK + i]);
    }
    return words(p);
  }
}
exports.default = AES;
exports.AES = AES;
exports.IGE = IGE;
