import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

function scryptAsync(pw: string, salt: Buffer, len: number): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(pw, salt, len, (err, key) => (err ? reject(err) : resolve(key))));
}

/** scrypt with a random salt, stored as "scrypt$<salt>$<hash>" (hex). */
export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(pw: string, stored: string) {
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const key = await scryptAsync(pw, Buffer.from(salt, "hex"), 64);
  const want = Buffer.from(hash, "hex");
  return want.length === key.length && timingSafeEqual(want, key);
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** A random token for a cookie or link; only its SHA-256 is stored. */
export function newToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: sha256(token) };
}

// Head Start Solutions administrators. Server-only, never sent to the browser.
// Override with ADMIN_EMAILS (comma-separated) in Vercel.
export function isAdminEmail(email: string) {
  const list = (process.env.ADMIN_EMAILS || "matt.mckinney@headstartsolutions.llc").split(",").map((e) => e.trim().toLowerCase());
  return list.includes(email.trim().toLowerCase());
}
