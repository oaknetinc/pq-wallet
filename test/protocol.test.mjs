import assert from "node:assert/strict";
import test from "node:test";
import { hexToBytes } from "../src/bytes.js";
import { parseAmount, formatAmount } from "../src/amounts.js";
import { listChains, parseCustomChain } from "../src/chains.js";
import { accountFromMnemonic, addressFromPublicKey, chainAddress, slip10Ed25519 } from "../src/hd.js";
import { paymentCommitment, signPayment, verifyPayment } from "../src/protocol.js";
import { decryptMnemonic, encryptMnemonic } from "../src/vault.js";

const MNEMONIC = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const account = accountFromMnemonic(MNEMONIC);

test("derives the published Ethereum and Bitcoin addresses", () => {
  assert.equal(addressFromPublicKey("evm", account.eth.uncompressed), "0x9858EfFD232B4033E47d90003D41EC34EcaEda94");
  assert.equal(addressFromPublicKey("p2wpkh", account.btc.compressed), "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu");
  const signet = addressFromPublicKey("p2wpkh-test", account.btcTest.compressed);
  assert.equal(signet, "tb1q6rz28mcfaxtmd6v789l9rrlrusdprr9pqcpvkl");
  assert.equal(chainAddress(account, listChains([], "testnet").find((item) => item.id === "bip122:signet")), signet);
});

test("follows the SLIP-0010 ed25519 vector", () => {
  const seed = hexToBytes("000102030405060708090a0b0c0d0e0f");
  assert.equal(Buffer.from(slip10Ed25519(seed, "m")).toString("hex"), "2b4be7f19ee27bbf30c667b642d5f4aa69fd169872f8fc3059c08ebae2eb19e7");
  assert.equal(
    Buffer.from(slip10Ed25519(seed, "m/0'")).toString("hex"),
    "68e0fe46dfb67e368c75379acec591dad19df3cde26e63b93a8e704f1dade7a3",
  );
});

test("ML-DSA receipt binds the chain and the classical key", () => {
  const payment = {
    pq: account.pqAddress,
    chain: "eip155:1",
    asset: "native",
    from: addressFromPublicKey("evm", account.eth.uncompressed),
    to: "0x0000000000000000000000000000000000000001",
    amount: "1000",
    nonce: "0",
    addressFormat: "evm",
    classicalPublicKey: Buffer.from(account.eth.uncompressed).toString("hex"),
  };
  const receipt = signPayment(account, payment);
  const checked = verifyPayment(receipt);
  assert.equal(checked.ok, true);
  assert.equal(checked.boundAddress, payment.from);
  assert.equal(receipt.commitment, paymentCommitment(payment));
  assert.equal(verifyPayment({ ...receipt, commitment: "00" }).ok, false);

  const routed = signPayment(account, { ...payment, toChain: "solana:mainnet", toAsset: "native", routeTo: "0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae", debit: "1000" });
  assert.equal(verifyPayment(routed).ok, true);
  assert.equal(verifyPayment({ ...routed, payment: { ...routed.payment, toChain: "eip155:8453" } }).ok, false);

  const otherChain = verifyPayment({
    ...receipt,
    payment: { ...payment, chain: "eip155:8453" },
  });
  assert.equal(otherChain.ok, false);

  const flipped = hexToBytes(receipt.signature);
  flipped[0] ^= 1;
  const badSignature = verifyPayment({ ...receipt, signature: Buffer.from(flipped).toString("hex") });
  assert.equal(badSignature.ok, false);

  assert.throws(() => signPayment(account, { ...payment, from: "0x0000000000000000000000000000000000000001" }));
});

test("formats base units without float rounding", () => {
  assert.equal(parseAmount("0.01", 18), 10_000_000_000_000_000n);
  assert.equal(formatAmount(parseAmount("1.2300", 8), 8), "1.23");
  assert.throws(() => parseAmount("0", 18));
  assert.throws(() => parseAmount("1.234", 2));
});

test("a custom chain stays an EVM chain with its own id", () => {
  const chain = parseCustomChain({
    name: "Example",
    chainId: "999",
    symbol: "ex",
    decimals: "18",
    rpc: "https://rpc.example",
  });
  assert.equal(chain.id, "eip155:999");
  assert.equal(chain.addressFormat, "evm");
  assert.equal(chain.network, "mainnet");
  const testChain = parseCustomChain({ name: "Example", chainId: "999", symbol: "EX", decimals: "18", rpc: "https://rpc.example" }, "testnet");
  assert.equal(listChains([testChain], "testnet").some((item) => item.id === "eip155:999"), true);
  assert.equal(listChains([testChain], "mainnet").some((item) => item.id === "eip155:999"), false);
  assert.throws(() => parseCustomChain({ ...chain, rpc: "http://rpc.example", chainId: 7, symbol: "EX", decimals: 18, name: "Example" }));
});

test("password vault round-trips the words", async () => {
  const vault = await encryptMnemonic(MNEMONIC, "correct horse");
  assert.equal(await decryptMnemonic(vault, "correct horse"), MNEMONIC);
  await assert.rejects(() => decryptMnemonic(vault, "nope"), /Wrong password/);
});
