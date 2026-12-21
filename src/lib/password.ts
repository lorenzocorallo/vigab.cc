import {
  type BinaryLike,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto"
import { promisify } from "node:util"

const derive = promisify<BinaryLike, BinaryLike, number, Buffer>(scrypt)
const KEY_LENGTH = 32

/** Salted scrypt hash, stored as `salt$key` in hex. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await derive(password, salt, KEY_LENGTH)
  return `${salt.toString("hex")}$${key.toString("hex")}`
}

export async function verifyPassword(
  password: string,
  stored: string
): Promise<boolean> {
  const [salt, key] = stored.split("$").map((part) => Buffer.from(part, "hex"))
  if (!salt?.length || key?.length !== KEY_LENGTH) return false
  return timingSafeEqual(await derive(password, salt, KEY_LENGTH), key)
}
