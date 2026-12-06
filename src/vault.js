import { bytesToHex, hexToBytes, utf8 } from "./bytes.js";

const ITERATIONS = 210_000;

async function deriveKey(password, salt) {
  const material = await crypto.subtle.importKey("raw", utf8(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptMnemonic(mnemonic, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, utf8(mnemonic));
  return {
    v: 1,
    kdf: "PBKDF2-SHA-256",
    iterations: ITERATIONS,
    salt: bytesToHex(salt),
    iv: bytesToHex(iv),
    ct: bytesToHex(new Uint8Array(ciphertext)),
  };
}

export async function decryptMnemonic(vault, password) {
  if (!vault || vault.v !== 1) throw new Error("This browser has no wallet.");
  try {
    const key = await deriveKey(password, hexToBytes(vault.salt));
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: hexToBytes(vault.iv) },
      key,
      hexToBytes(vault.ct),
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error("Wrong password.");
  }
}
