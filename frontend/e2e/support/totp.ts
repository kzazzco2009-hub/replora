import { createHmac } from "node:crypto";

const STEP_SECONDS = 30;
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Decode(secret: string): Buffer {
  const bits = [...secret.replace(/=+$/, "")]
    .map((char) => alphabet.indexOf(char).toString(2).padStart(5, "0"))
    .join("");
  return Buffer.from(
    bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2)),
  );
}

export const currentStep = () => Math.floor(Date.now() / 1000 / STEP_SECONDS);

/** RFC 6238 (HMAC-SHA1, 6 digits, 30 s steps) code for a given step. */
export function totpAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", base32Decode(secret))
    .update(counter)
    .digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const value = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, "0");
}

/** A 6-digit code the server accepts for none of the steps around now. */
export function wrongCode(secret: string): string {
  const now = currentStep();
  const valid = [-2, -1, 0, 1, 2, 3].map((n) => totpAt(secret, now + n));
  return ["000000", "111111", "222222"].find((c) => !valid.includes(c))!;
}
