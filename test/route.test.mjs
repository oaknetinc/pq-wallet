import assert from "node:assert/strict";
import test from "node:test";
import { BUILT_IN_CHAINS } from "../src/chains.js";
import { canRoute, inspectBitcoinPsbt, normalizeEvmQuote } from "../src/route.js";

const chain = (id) => BUILT_IN_CHAINS.find((item) => item.id === id);
const PSBT = "70736274ff0100bc02000000017db23aa8e3a20267fa50c93eb94b7b20e6d3db639acf641551a02c66163db3790000000000fdffffff04ee4d000000000000225120f9ba507bc8114718a0e16d70a22059162f24a7996ac4d1db1f26330c91c761de0000000000000000176a15316333353462363b3d7c6c6966699166ed437318cc386ceb0b00000000160014311564348890e005880a9bc834aaa5884f1b593226010000000000001600149ab105ce5f65cc9d3e51e4b2403eef1831eb5bfd000000000001011f10bfeb0b00000000160014311564348890e005880a9bc834aaa5884f1b59320000000000";
const BRIDGE = "bc1plxa9q77gz9r33g8pd4c2ygzezchjffuedtzdrkclyceseyw8v80qasmquf";
const FROM = "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh";

test("routes connect evm and bitcoin sources to solana", () => {
  assert.equal(canRoute(chain("eip155:1"), chain("solana:mainnet")), true);
  assert.equal(canRoute(chain("bip122:bitcoin"), chain("eip155:1")), true);
  assert.equal(canRoute(chain("solana:mainnet"), chain("eip155:1")), false);
  assert.equal(canRoute(chain("eip155:5042"), chain("eip155:1")), false);
  assert.equal(canRoute(chain("eip155:1"), chain("eip155:1")), false);
});

test("a bitcoin bridge psbt is capped to the amount plus a bounded fee", () => {
  const checked = inspectBitcoinPsbt(PSBT, { fromAddress: FROM, bridgeAddress: BRIDGE, amount: 20_000n });
  assert.equal(checked.leaving, 21_208n);
  assert.equal(checked.extras.length, 1);
  assert.throws(() => inspectBitcoinPsbt(PSBT, { fromAddress: FROM, bridgeAddress: BRIDGE, amount: 100n }));
  assert.throws(() => inspectBitcoinPsbt(PSBT, { fromAddress: FROM, bridgeAddress: "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu", amount: 20_000n }));
});

test("an evm route must call the pinned diamond for the exact amount", () => {
  const body = {
    tool: "near",
    estimate: { toAmount: "10", toAmountMin: "9", executionDuration: 30 },
    transactionRequest: {
      to: "0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE",
      data: "0xabcd",
      value: "1000",
      chainId: 1,
      gasLimit: "21000",
    },
  };
  const quote = normalizeEvmQuote(body, {
    fromChain: chain("eip155:1"),
    toChain: chain("solana:mainnet"),
    toAddress: "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk",
    amount: 1000n,
  });
  assert.equal(quote.kind, "evm");
  assert.equal(quote.debit, 1000n);
  assert.throws(() => normalizeEvmQuote(body, {
    fromChain: chain("eip155:1"),
    toChain: chain("solana:mainnet"),
    toAddress: "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk",
    amount: 1001n,
  }));
  assert.throws(() => normalizeEvmQuote({
    ...body,
    transactionRequest: { ...body.transactionRequest, to: "0x0000000000000000000000000000000000000001" },
  }, {
    fromChain: chain("eip155:1"),
    toChain: chain("solana:mainnet"),
    toAddress: "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk",
    amount: 1000n,
  }));
});
