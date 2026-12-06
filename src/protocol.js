import { sha256 } from "@noble/hashes/sha2.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { bytesToHex, hexToBytes, utf8 } from "./bytes.js";
import { addressFromPublicKey, pqAddress } from "./hd.js";

const CONTEXT = utf8("pq-wallet/pay/v1");
const FIELDS = [
  "pq",
  "chain",
  "asset",
  "from",
  "to",
  "amount",
  "nonce",
  "addressFormat",
  "classicalPublicKey",
];
const EXTRA = ["toChain", "toAsset", "routeTo", "debit"];

function field(value) {
  if (typeof value !== "string" || value.length === 0 || value.includes("\n")) {
    throw new Error("Payment field is invalid.");
  }
  return value;
}

function paymentMessage(payment) {
  const lines = ["pq-wallet/pay/v1"];
  for (const name of FIELDS) lines.push(field(payment[name]));
  for (const name of EXTRA) {
    const value = payment[name];
    if (value == null || value === "") continue;
    lines.push(`${name}=${field(value)}`);
  }
  if (!/^(0|[1-9][0-9]*)$/.test(payment.amount)) throw new Error("Amount is invalid.");
  if (!/^(0|[1-9][0-9]*)$/.test(payment.nonce)) throw new Error("Nonce is invalid.");
  return utf8(lines.join("\n"));
}

export function paymentCommitment(payment) {
  return bytesToHex(sha256(paymentMessage(payment)));
}

export function signPayment(account, payment) {
  const message = paymentMessage(payment);
  if (payment.pq !== account.pqAddress) throw new Error("Payment identity does not match this wallet.");
  const bound = addressFromPublicKey(payment.addressFormat, hexToBytes(payment.classicalPublicKey));
  if (bound.toLowerCase() !== payment.from.toLowerCase()) {
    throw new Error("From address does not match the classical key.");
  }
  const signature = ml_dsa65.sign(message, account.pqSecretKey, { context: CONTEXT });
  return {
    payment,
    publicKey: bytesToHex(account.pqPublicKey),
    signature: bytesToHex(signature),
    commitment: paymentCommitment(payment),
  };
}

export function verifyPayment(receipt) {
  try {
    const payment = receipt?.payment;
    const publicKey = hexToBytes(receipt?.publicKey ?? "");
    const signature = hexToBytes(receipt?.signature ?? "");
    if (publicKey.length !== ml_dsa65.lengths.publicKey) {
      return { ok: false, reason: "Public key is not ML-DSA-65." };
    }
    if (signature.length !== ml_dsa65.lengths.signature) {
      return { ok: false, reason: "Signature is not ML-DSA-65." };
    }
    if (pqAddress(publicKey) !== payment.pq) {
      return { ok: false, reason: "Public key does not match the pq address." };
    }
    const message = paymentMessage(payment);
    const commitment = paymentCommitment(payment);
    if (typeof receipt.commitment === "string" && receipt.commitment !== commitment) {
      return { ok: false, reason: "Payment hash does not match." };
    }
    const valid = ml_dsa65.verify(signature, message, publicKey, { context: CONTEXT });
    if (!valid) return { ok: false, reason: "ML-DSA signature is invalid." };
    const classical = hexToBytes(payment.classicalPublicKey);
    let bound;
    try {
      bound = addressFromPublicKey(payment.addressFormat, classical);
    } catch {
      return { ok: false, reason: "Classical public key does not match the address format." };
    }
    if (bound.toLowerCase() !== payment.from.toLowerCase()) {
      return { ok: false, reason: "Classical key does not control the from address." };
    }
    return { ok: true, payment, boundAddress: bound, commitment: paymentCommitment(payment) };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "Receipt is invalid." };
  }
}
