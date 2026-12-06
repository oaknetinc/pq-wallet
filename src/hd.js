import { hmac } from "@noble/hashes/hmac.js";
import { sha256, sha512, sha512_256 } from "@noble/hashes/sha2.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import { HDKey } from "@scure/bip32";
import { mnemonicToSeedSync } from "@scure/bip39";
import { base32nopad, base58, bech32 } from "@scure/base";
import { p2wpkh, TEST_NETWORK } from "@scure/btc-signer";
import { getAddress } from "viem";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { bytesToHex, concat, hexToBytes, utf8 } from "./bytes.js";

const HARDENED = 0x80000000;

function ser32(index) {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, index);
  return out;
}

// SLIP-0010 ed25519. Hardened indexes only. The 32-byte result is the seed.
export function slip10Ed25519(seed, path) {
  const indexes = path
    .split("/")
    .slice(1)
    .map((part) => {
      if (!part.endsWith("'")) throw new Error("Ed25519 paths must be hardened.");
      const index = Number(part.slice(0, -1));
      if (!Number.isInteger(index) || index < 0 || index >= HARDENED) {
        throw new Error("Bad derivation index.");
      }
      return index + HARDENED;
    });

  let secret = hmac(sha512, utf8("ed25519 seed"), seed);
  let key = secret.slice(0, 32);
  let chain = secret.slice(32);
  for (const index of indexes) {
    secret = hmac(sha512, chain, concat([Uint8Array.of(0), key, ser32(index)]));
    key = secret.slice(0, 32);
    chain = secret.slice(32);
  }
  return key;
}

export function evmAddress(uncompressedPublicKey) {
  if (uncompressedPublicKey.length !== 65 || uncompressedPublicKey[0] !== 4) {
    throw new Error("Expected an uncompressed secp256k1 public key.");
  }
  const hash = keccak_256(uncompressedPublicKey.subarray(1));
  return getAddress(`0x${bytesToHex(hash.slice(-20))}`);
}

export function algorandAddress(publicKey) {
  if (publicKey.length !== 32) throw new Error("Expected an Ed25519 public key.");
  const checksum = sha512_256(publicKey).slice(-4);
  const raw = new Uint8Array(36);
  raw.set(publicKey);
  raw.set(checksum, 32);
  return base32nopad.encode(raw);
}

export function solanaAddress(publicKey) {
  if (publicKey.length !== 32) throw new Error("Expected an Ed25519 public key.");
  return base58.encode(publicKey);
}

export function bitcoinAddress(compressedPublicKey, bitcoin = "main") {
  const network = bitcoin === "test" ? TEST_NETWORK : undefined;
  const address = p2wpkh(compressedPublicKey, network).address;
  if (!address) throw new Error("Could not derive a Bitcoin address.");
  return address;
}

export function pqAddress(publicKey) {
  if (publicKey.length !== ml_dsa65.lengths.publicKey) {
    throw new Error("Expected an ML-DSA-65 public key.");
  }
  return bech32.encode("pq", bech32.toWords(sha256(publicKey).slice(0, 20)));
}

function derivePq(bip39Seed) {
  const pqSeed = hkdf(sha256, bip39Seed, utf8("pq-wallet"), utf8("ml-dsa-65/v1"), 32);
  const slhSeed = hkdf(sha256, bip39Seed, utf8("pq-wallet"), utf8("slh-dsa-sha2-128s/v1"), 48);
  const pq = ml_dsa65.keygen(pqSeed);
  const slh = slh_dsa_sha2_128s.keygen(slhSeed);
  return {
    pqSeed,
    pqSecretKey: pq.secretKey,
    pqPublicKey: pq.publicKey,
    pqAddress: pqAddress(pq.publicKey),
    slhPublicKey: slh.publicKey,
  };
}

export function accountFromMnemonic(mnemonic, passphrase = "") {
  const bip39Seed = mnemonicToSeedSync(mnemonic, passphrase);
  const root = HDKey.fromMasterSeed(bip39Seed);
  const ethNode = root.derive("m/44'/60'/0'/0/0");
  const btcNode = root.derive("m/84'/0'/0'/0/0");
  const btcTestNode = root.derive("m/84'/1'/0'/0/0");
  const solSeed = slip10Ed25519(bip39Seed, "m/44'/501'/0'/0'");
  const algoSeed = slip10Ed25519(bip39Seed, "m/44'/283'/0'/0'/0'");
  const ethUncompressed = secp256k1.getPublicKey(ethNode.privateKey, false);
  const solPublicKey = ed25519.getPublicKey(solSeed);
  const algoPublicKey = ed25519.getPublicKey(algoSeed);
  return {
    ...derivePq(bip39Seed),
    eth: {
      privateKey: ethNode.privateKey,
      compressed: ethNode.publicKey,
      uncompressed: ethUncompressed,
    },
    btc: {
      privateKey: btcNode.privateKey,
      compressed: btcNode.publicKey,
    },
    btcTest: {
      privateKey: btcTestNode.privateKey,
      compressed: btcTestNode.publicKey,
    },
    sol: { seed: solSeed, publicKey: solPublicKey },
    algo: { seed: algoSeed, publicKey: algoPublicKey },
  };
}

export function classicalPublicKey(account, chain) {
  if (chain.addressFormat === "evm") return account.eth.uncompressed;
  if (chain.addressFormat === "p2wpkh") return account.btc.compressed;
  if (chain.addressFormat === "p2wpkh-test") return account.btcTest.compressed;
  if (chain.addressFormat === "solana") return account.sol.publicKey;
  if (chain.addressFormat === "algorand") return account.algo.publicKey;
  throw new Error("This chain has no address format.");
}

export function bitcoinSigner(account, chain) {
  return chain.addressFormat === "p2wpkh-test" ? account.btcTest : account.btc;
}

export function chainAddress(account, chain) {
  return addressFromPublicKey(chain.addressFormat, classicalPublicKey(account, chain));
}

export function addressFromPublicKey(format, publicKey) {
  if (format === "evm") return evmAddress(publicKey);
  if (format === "p2wpkh") return bitcoinAddress(publicKey, "main");
  if (format === "p2wpkh-test") return bitcoinAddress(publicKey, "test");
  if (format === "solana") return solanaAddress(publicKey);
  if (format === "algorand") return algorandAddress(publicKey);
  throw new Error("Unknown address format.");
}

export function publicKeyFromHex(format, hex) {
  const bytes = hexToBytes(hex);
  addressFromPublicKey(format, bytes);
  return bytes;
}
