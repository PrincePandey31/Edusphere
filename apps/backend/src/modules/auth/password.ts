import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error); else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${(await derive(password, salt)).toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string | null) {
  const valid = stored && /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/.test(stored);
  const [, salt, hash] = valid ? stored!.split("$") : ["", "0".repeat(32), "0".repeat(128)];
  const actual = await derive(password, Buffer.from(salt, "hex"));
  return Boolean(valid && timingSafeEqual(actual, Buffer.from(hash, "hex")));
}
