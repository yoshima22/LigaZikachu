import { createHash } from "node:crypto";
import { compare, hash } from "bcryptjs";

export async function hashPassword(value: string) {
  return hash(value, 10);
}

export async function verifyPassword(value: string, passwordHash: string) {
  return compare(value, passwordHash);
}

/** Marca curta da senha atual, gravada no JWT para invalidá-lo quando a senha muda. */
export function passwordVersion(passwordHash: string | null) {
  return createHash("sha256").update(passwordHash ?? "").digest("hex").slice(0, 16);
}
