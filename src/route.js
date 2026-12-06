import { Address, NETWORK, OutScript, Transaction } from "@scure/btc-signer";
import { hexToBytes } from "./bytes.js";

// LI.FI's deployed diamond. An EVM route that asks us to call any other contract is refused.
const DIAMOND = "0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae";

const LIFI = {
  "eip155:1": { id: 1, token: "ETH" },
  "eip155:8453": { id: 8453, token: "ETH" },
  "eip155:42161": { id: 42161, token: "ETH" },
  "eip155:10": { id: 10, token: "ETH" },
  "eip155:137": { id: 137, token: "POL" },
  "eip155:56": { id: 56, token: "BNB" },
  "eip155:43114": { id: 43114, token: "AVAX" },
  "solana:mainnet": { id: 1151111081099710, token: "SOL" },
  "bip122:bitcoin": { id: 20000000000001, token: "BTC" },
};

export function canRoute(from, to) {
  if (!from || !to || from.id === to.id) return false;
  if (!LIFI[from.id] || !LIFI[to.id]) return false;
  return from.family === "evm" || from.family === "bitcoin";
}

function feeCap(amount) {
  const share = amount / 5n;
  return share > 10_000n ? share : 10_000n;
}

export function inspectBitcoinPsbt(psbtHex, { fromAddress, bridgeAddress, amount }) {
  const psbt = hexToBytes(psbtHex);
  const tx = Transaction.fromPSBT(psbt);
  const coder = Address(NETWORK);
  let bridge = 0n;
  let change = 0n;
  const extras = [];
  for (const output of tx.outputs) {
    const value = BigInt(output.amount ?? 0);
    if (value === 0n) continue;
    let decoded;
    try {
      decoded = OutScript.decode(output.script);
    } catch {
      throw new Error("The Bitcoin route has an output this wallet will not sign.");
    }
    let address;
    try {
      address = coder.encode(decoded);
    } catch {
      throw new Error("The Bitcoin route has an output this wallet will not sign.");
    }
    if (address === bridgeAddress) bridge += value;
    else if (address === fromAddress) change += value;
    else extras.push({ address, amount: value });
  }
  if (bridge === 0n) throw new Error("The Bitcoin route does not pay the bridge address.");
  const extraTotal = extras.reduce((sum, item) => sum + item.amount, 0n);
  const fee = BigInt(tx.fee);
  const leaving = bridge + extraTotal + fee;
  if (leaving > amount + feeCap(amount)) {
    throw new Error("The Bitcoin route takes more than the amount and a bounded fee.");
  }
  for (const input of tx.inputs) {
    if (!input.witnessUtxo?.script) throw new Error("The Bitcoin route input is missing its previous output.");
    let decoded;
    try {
      decoded = OutScript.decode(input.witnessUtxo.script);
    } catch {
      throw new Error("The Bitcoin route spends an unsupported input.");
    }
    let address;
    try {
      address = coder.encode(decoded);
    } catch {
      throw new Error("The Bitcoin route spends an unsupported input.");
    }
    if (decoded.type !== "wpkh" || address !== fromAddress) {
      throw new Error("The Bitcoin route spends a coin this wallet does not control.");
    }
  }
  return { psbt, bridgeAddress, bridgeAmount: bridge, change, extras, fee, leaving };
}

function quoteAmounts(body) {
  const estimate = body.estimate ?? {};
  if (estimate.toAmount == null || estimate.toAmountMin == null) {
    throw new Error("The route did not say what arrives.");
  }
  return {
    tool: typeof body.tool === "string" && body.tool ? body.tool : "route",
    toAmount: BigInt(estimate.toAmount),
    toAmountMin: BigInt(estimate.toAmountMin),
    seconds: Number(estimate.executionDuration) || 0,
  };
}

export function normalizeEvmQuote(body, { fromChain, toChain, toAddress, amount }) {
  const tx = body.transactionRequest;
  if (!tx || typeof tx.to !== "string" || typeof tx.data !== "string" || tx.value == null) {
    throw new Error("This route does not return an EVM transaction.");
  }
  if (Number(tx.chainId) !== fromChain.chainId) throw new Error("The route is for a different chain.");
  if (tx.to.toLowerCase() !== DIAMOND) throw new Error("The route contract is not the LI.FI diamond.");
  if (!/^0x[0-9a-fA-F]*$/.test(tx.data)) throw new Error("The route transaction is not hex.");
  const value = BigInt(tx.value);
  if (value !== amount) throw new Error("The route would move a different amount than you entered.");
  return {
    kind: "evm",
    ...quoteAmounts(body),
    toChainId: toChain.id,
    recipient: toAddress,
    fromAmount: amount,
    debit: value,
    routeTo: tx.to,
    to: tx.to,
    data: tx.data,
    value,
    gas: tx.gasLimit != null ? BigInt(tx.gasLimit) : undefined,
  };
}

export function normalizeBitcoinQuote(body, { fromChain, toChain, fromAddress, toAddress, amount }) {
  const tx = body.transactionRequest;
  if (!tx || typeof tx.to !== "string" || typeof tx.data !== "string") {
    throw new Error("This route does not return a Bitcoin transaction.");
  }
  if (fromChain.family !== "bitcoin") throw new Error("This route has to start on Bitcoin.");
  const inspected = inspectBitcoinPsbt(tx.data, { fromAddress, bridgeAddress: tx.to, amount });
  return {
    kind: "bitcoin",
    ...quoteAmounts(body),
    toChainId: toChain.id,
    recipient: toAddress,
    fromAmount: amount,
    debit: inspected.leaving,
    routeTo: tx.to,
    psbtHex: tx.data,
    bridgeAddress: tx.to,
    extras: inspected.extras,
    fee: inspected.fee,
    leaving: inspected.leaving,
  };
}

export async function quoteNativeRoute({ fromChain, toChain, fromAddress, toAddress, amount }) {
  if (!canRoute(fromChain, toChain)) throw new Error("This pair has no route.");
  const params = new URLSearchParams({
    fromChain: String(LIFI[fromChain.id].id),
    toChain: String(LIFI[toChain.id].id),
    fromToken: LIFI[fromChain.id].token,
    toToken: LIFI[toChain.id].token,
    fromAmount: amount.toString(),
    fromAddress,
    toAddress,
    order: "CHEAPEST",
    integrator: "pq-wallet",
  });
  const response = await fetch(`https://li.quest/v1/quote?${params}`);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof body.message === "string" ? body.message : "No route for that payment.");
  }
  if (fromChain.family === "bitcoin") {
    return normalizeBitcoinQuote(body, { fromChain, toChain, fromAddress, toAddress, amount });
  }
  return normalizeEvmQuote(body, { fromChain, toChain, toAddress, amount });
}
