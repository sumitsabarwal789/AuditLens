// Turns passwords into hashes that are slow to guess, so a stolen database does not reveal them.
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// One hash takes 64 MB of memory and a noticeable part of a second.
const COST = { N: 2 ** 16, r: 8, p: 2, maxmem: 2 ** 27 };
const KEY_BYTES = 32;

/** The result holds the salt and the costs, so the costs can be raised later. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, COST);
  return [COST.N, COST.r, COST.p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function isPassword(password: string, hash: string): Promise<boolean> {
  const [N, r, p, salt = "", key = ""] = hash.split("$");
  const cost = { N: Number(N), r: Number(r), p: Number(p), maxmem: COST.maxmem };
  const actual = await deriveKey(password, Buffer.from(salt, "base64"), cost);
  return timingSafeEqual(actual, Buffer.from(key, "base64"));
}

function deriveKey(password: string, salt: Buffer, cost: typeof COST): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // The same letter can be typed as different characters, for example é. This makes them equal.
    scrypt(password.normalize("NFKC"), salt, KEY_BYTES, cost, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}
