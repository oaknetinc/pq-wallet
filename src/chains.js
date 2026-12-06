const HYBRID = "Settles with a classical signature. Every payment also carries ML-DSA-65.";

export const BUILT_IN_CHAINS = [
  {
    id: "eip155:1",
    name: "Ethereum",
    family: "evm",
    chainId: 1,
    symbol: "ETH",
    decimals: 18,
    rpc: "https://ethereum-rpc.publicnode.com",
    explorer: "https://etherscan.io/tx/",
    addressFormat: "evm",
    pq: "hybrid",
    pqNote: HYBRID,
  },
  {
    id: "eip155:8453",
    name: "Base",
    family: "evm",
    chainId: 8453,
    symbol: "ETH",
    decimals: 18,
    rpc: "https://base-rpc.publicnode.com",
    explorer: "https://basescan.org/tx/",
    addressFormat: "evm",
    pq: "hybrid",
    pqNote: HYBRID,
  },
  {
    id: "eip155:42161",
    name: "Arbitrum",
    family: "evm",
    chainId: 42161,
    symbol: "ETH",
    decimals: 18,
    rpc: "https://arbitrum-one-rpc.publicnode.com",
    explorer: "https://arbiscan.io/tx/",
    addressFormat: "evm",
    pq: "hybrid",
    pqNote: HYBRID,
  },
  {
    id: "eip155:10",
    name: "Optimism",
    family: "evm",
    chainId: 10,
    symbol: "ETH",
    decimals: 18,
    rpc: "https://optimism-rpc.publicnode.com",
    explorer: "https://optimistic.etherscan.io/tx/",
    addressFormat: "evm",
    pq: "hybrid",
    pqNote: HYBRID,
  },
  {
    id: "eip155:137",
    name: "Polygon",
    family: "evm",
    chainId: 137,
    symbol: "POL",
    decimals: 18,
    rpc: "https://polygon-bor-rpc.publicnode.com",
    explorer: "https://polygonscan.com/tx/",
    addressFormat: "evm",
    pq: "hybrid",
    pqNote: HYBRID,
  },
  {
    id: "eip155:56",
    name: "BNB Chain",
    family: "evm",
    chainId: 56,
    symbol: "BNB",
    decimals: 18,
    rpc: "https://bsc-rpc.publicnode.com",
    explorer: "https://bscscan.com/tx/",
    addressFormat: "evm",
    pq: "hybrid",
    pqNote: HYBRID,
  },
  {
    id: "eip155:43114",
    name: "Avalanche",
    family: "evm",
    chainId: 43114,
    symbol: "AVAX",
    decimals: 18,
    rpc: "https://avalanche-c-chain-rpc.publicnode.com",
    explorer: "https://snowtrace.io/tx/",
    addressFormat: "evm",
    pq: "hybrid",
    pqNote: HYBRID,
  },
  {
    id: "eip155:5042",
    name: "Arc",
    family: "evm",
    chainId: 5042,
    symbol: "USDC",
    decimals: 18,
    rpc: "https://rpc.mainnet.arc.io",
    explorer: "https://explorer.arc.io/tx/",
    addressFormat: "evm",
    pq: "verifier",
    pqNote: "Spends still settle with secp256k1. Arc can also verify SLH-DSA inside contracts. Payments carry ML-DSA-65.",
  },
  {
    id: "bip122:bitcoin",
    name: "Bitcoin",
    family: "bitcoin",
    symbol: "BTC",
    decimals: 8,
    rpc: "https://blockstream.info/api",
    explorer: "https://blockstream.info/tx/",
    addressFormat: "p2wpkh",
    pq: "hybrid",
    pqNote: "Native segwit settles with secp256k1. Post-quantum output types are still proposals. Payments carry ML-DSA-65.",
  },
  {
    id: "solana:mainnet",
    name: "Solana",
    family: "solana",
    symbol: "SOL",
    decimals: 9,
    rpc: "https://solana-rpc.publicnode.com",
    explorer: "https://solscan.io/tx/",
    addressFormat: "solana",
    pq: "hybrid",
    pqNote: HYBRID,
  },
  {
    id: "algorand:mainnet",
    name: "Algorand",
    family: "algorand",
    symbol: "ALGO",
    decimals: 6,
    rpc: "https://mainnet-api.algonode.cloud",
    explorer: "https://allo.info/tx/",
    addressFormat: "algorand",
    pq: "hybrid",
    pqNote: "This account is Ed25519. Algorand also has Falcon-1024 accounts. Payments from this wallet carry ML-DSA-65.",
  },
];

export const TEST_CHAINS = [
  {
    id: "eip155:11155111",
    name: "Sepolia",
    family: "evm",
    chainId: 11155111,
    symbol: "ETH",
    decimals: 18,
    rpc: "https://ethereum-sepolia-rpc.publicnode.com",
    explorer: "https://sepolia.etherscan.io/tx/",
    addressFormat: "evm",
    network: "testnet",
    faucets: [
      { label: "Get Sepolia ETH", href: "https://sepolia-faucet.pk910.de/" },
      { label: "Google Cloud faucet", href: "https://cloud.google.com/application/web3/faucet/ethereum/sepolia" },
    ],
    faucetNote: "Mine a little on the proof-of-work faucet, or sign in with Google. Paste the address above.",
    pq: "hybrid",
    pqNote: HYBRID,
  },
  {
    id: "eip155:84532",
    name: "Base Sepolia",
    family: "evm",
    chainId: 84532,
    symbol: "ETH",
    decimals: 18,
    rpc: "https://base-sepolia-rpc.publicnode.com",
    explorer: "https://sepolia.basescan.org/tx/",
    addressFormat: "evm",
    network: "testnet",
    faucets: [
      { label: "Get Base Sepolia ETH", href: "https://portal.cdp.coinbase.com/products/faucet" },
    ],
    faucetNote: "Coinbase asks you to sign in. This is the same EVM address as Sepolia.",
    pq: "hybrid",
    pqNote: HYBRID,
  },
  {
    id: "bip122:signet",
    name: "Bitcoin signet",
    family: "bitcoin",
    symbol: "sBTC",
    decimals: 8,
    rpc: "https://mempool.space/signet/api",
    explorer: "https://mempool.space/signet/tx/",
    addressFormat: "p2wpkh-test",
    network: "testnet",
    faucets: [
      { label: "Get signet bitcoin", href: "https://bitcoinsignetfaucet.com/" },
    ],
    faucetNote: "Use the tb1 address above. These coins stay on signet.",
    pq: "hybrid",
    pqNote: "Signet settles with secp256k1. Payments carry ML-DSA-65. These coins stay on signet.",
  },
  {
    id: "solana:devnet",
    name: "Solana devnet",
    family: "solana",
    symbol: "SOL",
    decimals: 9,
    rpc: "https://api.devnet.solana.com",
    explorer: "https://explorer.solana.com/tx/{tx}?cluster=devnet",
    addressFormat: "solana",
    network: "testnet",
    faucets: [
      { label: "Get devnet SOL", href: "https://faucet.solana.com" },
    ],
    faucetNote: "The public RPC airdrop is closed. Request SOL on the Solana faucet and paste the address above.",
    pq: "hybrid",
    pqNote: HYBRID,
  },
  {
    id: "algorand:testnet",
    name: "Algorand testnet",
    family: "algorand",
    symbol: "ALGO",
    decimals: 6,
    rpc: "https://testnet-api.algonode.cloud",
    explorer: "https://testnet.explorer.perawallet.app/tx/",
    addressFormat: "algorand",
    network: "testnet",
    faucets: [
      { label: "Get test ALGO", href: "https://lora.algokit.io/testnet/fund" },
    ],
    faucetNote: "The dispenser asks you to pass a check. Paste the address above.",
    pq: "hybrid",
    pqNote: "This account is Ed25519. Testnet coins stay on Algorand testnet. Payments carry ML-DSA-65.",
  },
];

export function listChains(custom = [], network = "mainnet") {
  const built = network === "testnet" ? TEST_CHAINS : BUILT_IN_CHAINS;
  const byId = new Map(built.map((chain) => [chain.id, chain]));
  for (const chain of custom) {
    if ((chain.network || "mainnet") === network) byId.set(chain.id, chain);
  }
  return [...byId.values()];
}

export function explorerTx(chain, hash) {
  if (!chain.explorer || !hash) return "";
  if (chain.explorer.includes("{tx}")) return chain.explorer.replaceAll("{tx}", hash);
  return `${chain.explorer}${hash}`;
}

export function parseCustomChain(input, network = "mainnet") {
  const name = String(input.name ?? "").trim();
  const symbol = String(input.symbol ?? "").trim().toUpperCase();
  const rpc = String(input.rpc ?? "").trim();
  const explorer = String(input.explorer ?? "").trim();
  const chainId = Number(input.chainId);
  const decimals = Number(input.decimals);
  if (name.length < 1 || name.length > 32) throw new Error("Name must be 1 to 32 characters.");
  if (!/^[A-Z0-9]{1,8}$/.test(symbol)) throw new Error("Symbol must be 1 to 8 letters or digits.");
  if (!Number.isInteger(chainId) || chainId <= 0) throw new Error("Chain ID must be a positive integer.");
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new Error("Decimals must be from 0 to 18.");
  }
  if (!rpc.startsWith("https://")) throw new Error("RPC must be an https URL.");
  if (explorer && !explorer.startsWith("https://")) throw new Error("Explorer must be an https URL.");
  return {
    id: `eip155:${chainId}`,
    name,
    family: "evm",
    chainId,
    symbol,
    decimals,
    rpc,
    explorer,
    addressFormat: "evm",
    pq: "hybrid",
    pqNote: "Custom EVM chain. Settlement is secp256k1. Payments carry ML-DSA-65.",
    network: network === "testnet" ? "testnet" : "mainnet",
    custom: true,
  };
}
