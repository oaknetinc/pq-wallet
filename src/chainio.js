import { createPublicClient, createWalletClient, defineChain, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { getAddress, isAddress } from "viem";
import { Address, NETWORK, selectUTXO, TEST_NETWORK, Transaction } from "@scure/btc-signer";
import { EsploraProvider } from "@scure/btc-signer/net.js";
import { base32nopad } from "@scure/base";
import { bytesToHex } from "./bytes.js";
import { algorandAddress, bitcoinSigner, chainAddress, classicalPublicKey } from "./hd.js";
import { signPayment } from "./protocol.js";
import { inspectBitcoinPsbt } from "./route.js";

function evmChain(chain) {
  return defineChain({
    id: chain.chainId,
    name: chain.name,
    nativeCurrency: { name: chain.symbol, symbol: chain.symbol, decimals: chain.decimals },
    rpcUrls: { default: { http: [chain.rpc] } },
  });
}

function evmClient(chain) {
  return createPublicClient({ chain: evmChain(chain), transport: http(chain.rpc) });
}

// Esplora calls this as a method. A bare window.fetch then throws "Illegal invocation".
function browserFetch(input, init) {
  return fetch(input, init);
}

function bitcoinNetwork(chain) {
  return chain.addressFormat === "p2wpkh-test" ? TEST_NETWORK : NETWORK;
}

function esplora(chain) {
  return new EsploraProvider(browserFetch, chain.rpc, bitcoinNetwork(chain));
}

export async function validateRecipient(chain, address) {
  const to = address.trim();
  if (!to) throw new Error("Enter a recipient.");
  if (chain.addressFormat === "evm") {
    if (!isAddress(to)) throw new Error("That is not an EVM address.");
    return getAddress(to);
  }
  if (chain.addressFormat === "p2wpkh") {
    try {
      Address(bitcoinNetwork(chain)).decode(to);
    } catch {
      throw new Error("That is not a Bitcoin address.");
    }
    return to;
  }
  if (chain.addressFormat === "solana") {
    const { PublicKey } = await import("@solana/web3.js");
    try {
      const key = new PublicKey(to);
      if (key.toBase58() !== to) throw new Error("bad");
    } catch {
      throw new Error("That is not a Solana address.");
    }
    return to;
  }
  if (chain.addressFormat === "algorand") {
    try {
      const raw = base32nopad.decode(to);
      if (raw.length !== 36 || algorandAddress(raw.slice(0, 32)) !== to) throw new Error("bad");
    } catch {
      throw new Error("That is not an Algorand address.");
    }
    return to;
  }
  throw new Error("This chain cannot check that address.");
}

export async function fetchBalance(chain, address) {
  if (chain.family === "evm") {
    return evmClient(chain).getBalance({ address });
  }
  if (chain.family === "bitcoin") {
    const net = esplora(chain);
    const balance = await net.balance(address);
    return balance.balance;
  }
  if (chain.family === "solana") {
    const response = await fetch(chain.rpc, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [address] }),
    });
    const body = await response.json();
    if (body.error) throw new Error(body.error.message || "Solana balance failed.");
    return BigInt(body.result.value);
  }
  if (chain.family === "algorand") {
    const response = await fetch(`${chain.rpc}/v2/accounts/${address}`);
    if (response.status === 404) return 0n;
    if (!response.ok) throw new Error("Algorand balance failed.");
    const body = await response.json();
    return BigInt(body.amount);
  }
  throw new Error("This chain has no balance reader.");
}

function paymentFor(account, chain, to, amount, nonce) {
  return {
    pq: account.pqAddress,
    chain: chain.id,
    asset: "native",
    from: chainAddress(account, chain),
    to,
    amount: amount.toString(),
    nonce: nonce.toString(),
    addressFormat: chain.addressFormat,
    classicalPublicKey: bytesToHex(classicalPublicKey(account, chain)),
  };
}

async function sendEvm(account, chain, to, amount) {
  const client = evmClient(chain);
  const from = chainAddress(account, chain);
  const nonce = await client.getTransactionCount({ address: from, blockTag: "pending" });
  const receipt = signPayment(account, paymentFor(account, chain, to, amount, BigInt(nonce)));
  const wallet = createWalletClient({
    account: privateKeyToAccount(`0x${bytesToHex(account.eth.privateKey)}`),
    chain: evmChain(chain),
    transport: http(chain.rpc),
  });
  const txHash = await wallet.sendTransaction({ to, value: amount, nonce });
  return { txHash, receipt };
}

async function sendBitcoin(account, chain, to, amount) {
  const from = chainAddress(account, chain);
  const net = esplora(chain);
  const unspent = await net.unspent(from);
  const selected = selectUTXO(unspent.utxo, [{ address: to, amount }], "default", {
    feePerByte: await net.fee(2),
    changeAddress: from,
  });
  if (!selected) throw new Error("Not enough bitcoin to cover the amount and the fee.");
  selected.tx.sign(bitcoinSigner(account, chain).privateKey);
  selected.tx.finalize();
  const localNonce = readLocalNonce(chain.id);
  const receipt = signPayment(account, paymentFor(account, chain, to, amount, localNonce));
  const txHash = await net.sendTx(selected.tx.hex);
  writeLocalNonce(chain.id, localNonce + 1n);
  return { txHash, receipt };
}

async function sendSolana(account, chain, to, amount) {
  const { Connection, Keypair, PublicKey, SystemProgram, Transaction } = await import("@solana/web3.js");
  const signer = await Keypair.fromSeed(account.sol.seed);
  const connection = new Connection(chain.rpc, "confirmed");
  const transaction = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: signer.publicKey,
      toPubkey: new PublicKey(to),
      lamports: amount,
    }),
  );
  const latest = await connection.getLatestBlockhash();
  transaction.recentBlockhash = latest.blockhash;
  transaction.feePayer = signer.publicKey;
  await transaction.sign(signer);
  const localNonce = readLocalNonce(chain.id);
  const receipt = signPayment(account, paymentFor(account, chain, to, amount, localNonce));
  const txHash = await connection.sendRawTransaction(await transaction.serialize());
  writeLocalNonce(chain.id, localNonce + 1n);
  return { txHash, receipt };
}

async function sendAlgorand(account, chain, to, amount) {
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount is too large to send.");
  const loaded = await import("algosdk");
  const algosdk = loaded.default ?? loaded;
  const client = new algosdk.Algodv2("", chain.rpc, "");
  const suggestedParams = await client.getTransactionParams().do();
  const txn = algosdk.makePaymentTxnWithSuggestedParamsFromObject({
    sender: chainAddress(account, chain),
    receiver: to,
    amount: Number(amount),
    suggestedParams,
  });
  const secret = new Uint8Array(64);
  secret.set(account.algo.seed);
  secret.set(account.algo.publicKey, 32);
  const localNonce = readLocalNonce(chain.id);
  const receipt = signPayment(account, paymentFor(account, chain, to, amount, localNonce));
  const sent = await client.sendRawTransaction(txn.signTxn(secret)).do();
  writeLocalNonce(chain.id, localNonce + 1n);
  return { txHash: sent.txid, receipt };
}

function nonceKey(chainId) {
  return `pq-wallet/nonce/${chainId}`;
}

function readLocalNonce(chainId) {
  if (typeof localStorage === "undefined") return 0n;
  const stored = localStorage.getItem(nonceKey(chainId));
  return stored && /^(0|[1-9][0-9]*)$/.test(stored) ? BigInt(stored) : 0n;
}

function writeLocalNonce(chainId, nonce) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(nonceKey(chainId), nonce.toString());
}

function routePayment(account, chain, quote, nonce) {
  return {
    ...paymentFor(account, chain, quote.recipient, quote.fromAmount, nonce),
    toChain: quote.toChainId,
    toAsset: "native",
    routeTo: quote.routeTo,
    debit: quote.debit.toString(),
  };
}

async function sendEvmRoute(account, chain, quote) {
  const client = evmClient(chain);
  const from = chainAddress(account, chain);
  const nonce = await client.getTransactionCount({ address: from, blockTag: "pending" });
  const receipt = signPayment(account, routePayment(account, chain, quote, BigInt(nonce)));
  const wallet = createWalletClient({
    account: privateKeyToAccount(`0x${bytesToHex(account.eth.privateKey)}`),
    chain: evmChain(chain),
    transport: http(chain.rpc),
  });
  const txHash = await wallet.sendTransaction({
    to: quote.to,
    value: quote.value,
    data: quote.data,
    nonce,
    gas: quote.gas,
  });
  return { txHash, receipt };
}

async function sendBitcoinRoute(account, chain, quote) {
  const from = chainAddress(account, chain);
  const checked = inspectBitcoinPsbt(quote.psbtHex, {
    fromAddress: from,
    bridgeAddress: quote.bridgeAddress,
    amount: quote.fromAmount,
  });
  if (checked.leaving !== quote.leaving) throw new Error("The Bitcoin route changed.");
  const localNonce = readLocalNonce(chain.id);
  const receipt = signPayment(account, routePayment(account, chain, quote, localNonce));
  const tx = Transaction.fromPSBT(checked.psbt);
  tx.sign(bitcoinSigner(account, chain).privateKey);
  tx.finalize();
  const txHash = await esplora(chain).sendTx(tx.hex);
  writeLocalNonce(chain.id, localNonce + 1n);
  return { txHash, receipt };
}

export async function sendRoute(account, chain, quote) {
  if (quote.kind === "bitcoin") return sendBitcoinRoute(account, chain, quote);
  if (quote.kind === "evm") return sendEvmRoute(account, chain, quote);
  throw new Error("This route cannot be signed.");
}

export async function sendNative(account, chain, to, amount) {
  if (chain.family === "evm") return sendEvm(account, chain, to, amount);
  if (chain.family === "bitcoin") return sendBitcoin(account, chain, to, amount);
  if (chain.family === "solana") return sendSolana(account, chain, to, amount);
  if (chain.family === "algorand") return sendAlgorand(account, chain, to, amount);
  throw new Error("This chain cannot send yet.");
}

export function explainSendError(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (/insufficient funds/i.test(message)) {
    return "The balance does not cover the amount and the network fee.";
  }
  if (/Not enough bitcoin/i.test(message)) return message;
  return message.length > 240 ? `${message.slice(0, 240)}…` : message;
}
