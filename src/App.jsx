import { useEffect, useMemo, useState } from "react";
import { generateMnemonic, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english";
import { formatAmount, parseAmount } from "./amounts.js";
import { explorerTx, listChains, parseCustomChain } from "./chains.js";
import { explainSendError, fetchBalance, sendNative, sendRoute, validateRecipient } from "./chainio.js";
import { bytesToHex } from "./bytes.js";
import { accountFromMnemonic, chainAddress } from "./hd.js";
import { verifyPayment } from "./protocol.js";
import { canRoute, quoteNativeRoute } from "./route.js";
import { decryptMnemonic, encryptMnemonic } from "./vault.js";

const VAULT_KEY = "pq-wallet/vault";
const CHAINS_KEY = "pq-wallet/chains";
const RECEIPTS_KEY = "pq-wallet/receipts";
const NETWORK_KEY = "pq-wallet/network";

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function normalizePhrase(value) {
  return value.trim().toLowerCase().split(/\s+/).join(" ");
}

async function copyText(value) {
  await navigator.clipboard.writeText(value);
}

export function App() {
  const [vault, setVault] = useState(() => readJson(VAULT_KEY, null));
  const [account, setAccount] = useState(null);
  const [screen, setScreen] = useState(() => (readJson(VAULT_KEY, null) ? "unlock" : "welcome"));
  const [network, setNetwork] = useState(() => (localStorage.getItem(NETWORK_KEY) === "testnet" ? "testnet" : "mainnet"));

  function chooseNetwork(next) {
    localStorage.setItem(NETWORK_KEY, next);
    setNetwork(next);
  }

  function openAccount(mnemonic) {
    setAccount(accountFromMnemonic(mnemonic));
    setScreen("wallet");
  }

  if (screen === "wallet" && account) {
    return <Wallet account={account} network={network} onNetwork={chooseNetwork} onLock={() => { setAccount(null); setScreen(vault ? "unlock" : "welcome"); }} />;
  }

  return (
    <main className="shell">
      <section className="card">
        {screen === "welcome" && (
          <Welcome
            onPractice={() => { chooseNetwork("testnet"); setScreen("create"); }}
            onCreate={() => { chooseNetwork("mainnet"); setScreen("create"); }}
            onRestore={() => setScreen("restore")}
          />
        )}
        {screen === "create" && (
          <Create
            onBack={() => setScreen("welcome")}
            onDone={async (password, mnemonic) => {
              const next = await encryptMnemonic(mnemonic, password);
              localStorage.setItem(VAULT_KEY, JSON.stringify(next));
              setVault(next);
              openAccount(mnemonic);
            }}
          />
        )}
        {screen === "restore" && (
          <Restore
            onBack={() => setScreen("welcome")}
            onDone={async (password, mnemonic) => {
              const next = await encryptMnemonic(mnemonic, password);
              localStorage.setItem(VAULT_KEY, JSON.stringify(next));
              setVault(next);
              openAccount(mnemonic);
            }}
          />
        )}
        {screen === "unlock" && vault && (
          <Unlock
            onUnlock={async (password) => openAccount(await decryptMnemonic(vault, password))}
          />
        )}
      </section>
    </main>
  );
}

function Welcome({ onPractice, onCreate, onRestore }) {
  const [checking, setChecking] = useState(false);
  return (
    <>
      <p className="kicker">Post-quantum</p>
      <h1>PQ Wallet</h1>
      <p className="lede">
        One ML-DSA-65 key signs every payment. Practice with Sepolia, Base Sepolia, Bitcoin signet, Solana devnet, and Algorand testnet. The same words also open the mainnet accounts.
      </p>
      <div className="stack">
        <button className="button" type="button" onClick={onPractice}>Practice with testnet coins</button>
        <button className="ghost" type="button" onClick={onCreate}>Create on mainnet</button>
        <button className="ghost" type="button" onClick={onRestore}>Restore with words</button>
        <button className="ghost" type="button" onClick={() => setChecking((value) => !value)}>
          {checking ? "Hide checker" : "Check a payment"}
        </button>
      </div>
      {checking && <VerifyBox />}
    </>
  );
}

function Create({ onBack, onDone }) {
  const [step, setStep] = useState("password");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [mnemonic, setMnemonic] = useState("");
  const [checks, setChecks] = useState([]);
  const [answers, setAnswers] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const words = mnemonic ? mnemonic.split(" ") : [];

  function reveal(event) {
    event.preventDefault();
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (password !== again) {
      setError("Passwords do not match.");
      return;
    }
    const phrase = generateMnemonic(wordlist, 128);
    const picks = [];
    while (picks.length < 3) {
      const index = Math.floor(Math.random() * 12);
      if (!picks.includes(index)) picks.push(index);
    }
    setMnemonic(phrase);
    setChecks(picks.sort((a, b) => a - b));
    setAnswers({});
    setError("");
    setStep("words");
  }

  async function finish(event) {
    event.preventDefault();
    const matched = checks.every((index) => answers[index]?.trim().toLowerCase() === words[index]);
    if (!matched) {
      setError("Those words do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onDone(password, mnemonic);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the wallet.");
      setBusy(false);
    }
  }

  if (step === "password") {
    return (
      <form className="stack" onSubmit={reveal}>
        <p className="kicker">New wallet</p>
        <h1>Lock it on this device</h1>
        <p className="lede">The password encrypts the words in this browser. The words remain the backup.</p>
        <label className="field"><span>Password</span><input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <label className="field"><span>Again</span><input type="password" autoComplete="new-password" value={again} onChange={(event) => setAgain(event.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button className="ghost" type="button" onClick={onBack}>Back</button>
          <button className="button" type="submit">Continue</button>
        </div>
      </form>
    );
  }

  if (step === "words") {
    return (
      <div>
        <p className="kicker">Write these down</p>
        <h1>12 words</h1>
        <p className="lede">Anyone who reads them can sign for every chain in this wallet.</p>
        <div className="words">
          {words.map((word, index) => (
            <div className="word" key={word + index}><b>{index + 1}</b><span>{word}</span></div>
          ))}
        </div>
        <button className="button" type="button" onClick={() => setStep("confirm")}>I wrote them down</button>
      </div>
    );
  }

  return (
    <form className="stack" onSubmit={finish}>
      <p className="kicker">Confirm</p>
      <h1>Three of the words</h1>
      {checks.map((index) => (
        <label className="field" key={index}>
          <span>Word {index + 1}</span>
          <input value={answers[index] ?? ""} autoComplete="off" spellCheck={false} onChange={(event) => setAnswers({ ...answers, [index]: event.target.value })} />
        </label>
      ))}
      {error && <p className="error">{error}</p>}
      <button className="button" type="submit" disabled={busy}>{busy ? "Saving…" : "Open the wallet"}</button>
    </form>
  );
}

function Restore({ onBack, onDone }) {
  const [phrase, setPhrase] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const mnemonic = normalizePhrase(phrase);
    if (!validateMnemonic(mnemonic, wordlist)) {
      setError("Those words are not a 12-word wallet.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      await onDone(password, mnemonic);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not restore.");
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <p className="kicker">Restore</p>
      <h1>Enter the words</h1>
      <label className="field"><span>12 words</span><textarea value={phrase} spellCheck={false} autoComplete="off" onChange={(event) => setPhrase(event.target.value)} /></label>
      <label className="field"><span>New device password</span><input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="ghost" type="button" onClick={onBack}>Back</button>
        <button className="button" type="submit" disabled={busy}>{busy ? "Restoring…" : "Restore"}</button>
      </div>
    </form>
  );
}

function Unlock({ onUnlock }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onUnlock(password);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not unlock.");
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <p className="kicker">Locked</p>
      <h1>PQ Wallet</h1>
      <label className="field"><span>Password</span><input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      {error && <p className="error">{error}</p>}
      <button className="button" type="submit" disabled={busy}>{busy ? "Unlocking…" : "Unlock"}</button>
    </form>
  );
}

function Wallet({ account, network, onNetwork, onLock }) {
  const [custom, setCustom] = useState(() => readJson(CHAINS_KEY, []));
  const chains = useMemo(() => listChains(custom, network), [custom, network]);
  const [chainId, setChainId] = useState(chains[0].id);
  const [tab, setTab] = useState("send");
  const chain = chains.find((item) => item.id === chainId) ?? chains[0];
  const address = chainAddress(account, chain);
  const [balance, setBalance] = useState(null);
  const [balanceError, setBalanceError] = useState("");
  const [copied, setCopied] = useState("");
  const [receipts, setReceipts] = useState(() => readJson(RECEIPTS_KEY, []));

  useEffect(() => {
    let cancel = false;
    setBalance(null);
    setBalanceError("");
    fetchBalance(chain, address)
      .then((value) => { if (!cancel) setBalance(value); })
      .catch((error) => { if (!cancel) setBalanceError(explainSendError(error)); });
    return () => { cancel = true; };
  }, [chain, address]);

  function remember(receipt, txHash) {
    const stored = { ...receipt, txHash, savedAt: new Date().toISOString() };
    const next = [stored, ...readJson(RECEIPTS_KEY, [])].slice(0, 40);
    localStorage.setItem(RECEIPTS_KEY, JSON.stringify(next));
    setReceipts(next);
    return stored;
  }

  return (
    <main className="shell">
      <section className="card">
        <div className="top">
          <p className="kicker">ML-DSA-65</p>
          <button className="ghost" type="button" onClick={onLock}>Lock</button>
        </div>
        <div className="modes">
          <button className={network === "mainnet" ? "chip active" : "chip"} type="button" onClick={() => { onNetwork("mainnet"); setChainId(listChains(custom, "mainnet")[0].id); setTab("send"); }}>Mainnet</button>
          <button className={network === "testnet" ? "chip active" : "chip"} type="button" onClick={() => { onNetwork("testnet"); setChainId(listChains(custom, "testnet")[0].id); setTab("send"); }}>Testnet</button>
        </div>
        {network === "testnet" && (
          <>
            <p className="banner">Testnet. These coins have no mainnet value.</p>
            <ol className="steps">
              <li>Copy the address.</li>
              <li>Open Receive and get test coins from a faucet.</li>
              <li>Send a small amount, then open the explorer link.</li>
            </ol>
          </>
        )}
        <p className="identity">{account.pqAddress}</p>
        <div className="chips">
          {chains.map((item) => (
            <button key={item.id} className={item.id === chain.id ? "chip active" : "chip"} type="button" onClick={() => { setChainId(item.id); setTab("send"); }}>
              {item.name}
            </button>
          ))}
          <button className="chip-add" type="button" onClick={() => setTab("add")}>Add chain</button>
        </div>
        <p className="balance">{balanceError ? "—" : balance === null ? "…" : formatAmount(balance, chain.decimals)}</p>
        <p className="symbol">{chain.symbol} on {chain.name}</p>
        {balanceError && <p className="error">{balanceError}</p>}
        <p className="note">{chain.pqNote}</p>
        <div className="address">
          <code>{address}</code>
          <button className="ghost" type="button" onClick={() => copyText(address).then(() => setCopied("address"))}>
            {copied === "address" ? "Copied" : "Copy"}
          </button>
        </div>
        {chain.family === "evm" && <p className="small muted">This EVM address is the same on every EVM chain.</p>}
        <div className="tabs">
          {["send", "receive", "check"].map((item) => (
            <button key={item} className={tab === item ? "active" : ""} type="button" onClick={() => setTab(item)}>
              {item === "check" ? "Check" : item[0].toUpperCase() + item.slice(1)}
            </button>
          ))}
        </div>
        {tab === "send" && (
          <SendForm
            account={account}
            chain={chain}
            chains={chains}
            balance={balance}
            onSent={(sent) => {
              remember(sent.receipt, sent.txHash);
              setBalance(null);
              fetchBalance(chain, address).then(setBalance).catch((error) => setBalanceError(explainSendError(error)));
            }}
          />
        )}
        {tab === "receive" && (
          <Receive chain={chain} />
        )}
        {tab === "check" && <VerifyBox />}
        {tab === "add" && (
          <AddChain
            network={network}
            onSave={(next) => {
              const tagged = { ...next, network };
              const stored = custom.filter((item) => item.id !== tagged.id).concat(tagged);
              localStorage.setItem(CHAINS_KEY, JSON.stringify(stored));
              setCustom(stored);
              setChainId(tagged.id);
              setTab("send");
            }}
          />
        )}
        <details>
          <summary>Account paths</summary>
          <ul>
            <li>ML-DSA-65 and SLH-DSA-SHA2-128s are derived from the seed with separate HKDF labels.</li>
            <li>EVM <code>m/44'/60'/0'/0/0</code></li>
            <li>Bitcoin {network === "testnet" ? <code>m/84'/1'/0'/0/0</code> : <code>m/84'/0'/0'/0/0</code>}</li>
            <li>Solana <code>m/44'/501'/0'/0'</code></li>
            <li>Algorand <code>m/44'/283'/0'/0'/0'</code></li>
          </ul>
          <p>Hash-based recovery public key</p>
          <p className="identity">{bytesToHex(account.slhPublicKey)}</p>
        </details>
        <History items={receipts.filter((item) => item.payment?.chain === chain.id)} />
      </section>
    </main>
  );
}

function SendForm({ account, chain, chains, balance, onSent }) {
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [review, setReview] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const destinations = chains.filter((item) => canRoute(chain, item));
  const destination = destinations.find((item) => item.id === destinationId) ?? null;

  useEffect(() => {
    setReview(null);
    setDone(null);
    setError("");
    setDestinationId("");
  }, [chain.id]);

  async function prepare(event) {
    event.preventDefault();
    setError("");
    try {
      const target = destination ?? chain;
      const recipient = await validateRecipient(target, to);
      const base = parseAmount(amount, chain.decimals);
      if (!destination && recipient.toLowerCase() === chainAddress(account, chain).toLowerCase()) {
        throw new Error("Choose a different recipient.");
      }
      if (balance === null) throw new Error("The balance is still loading.");
      if (!destination && base > balance) throw new Error("Amount is larger than the balance.");
      if (destination && base > balance) throw new Error("Amount is larger than the balance.");
      if (destination && chain.family === "evm" && base >= balance) {
        throw new Error("Leave some of the balance for the network fee.");
      }
      if (!destination) {
        setReview({ recipient, base });
        return;
      }
      setBusy(true);
      const quote = await quoteNativeRoute({
        fromChain: chain,
        toChain: destination,
        fromAddress: chainAddress(account, chain),
        toAddress: recipient,
        amount: base,
      });
      if (quote.debit > balance) throw new Error("The route needs more than the balance once its fee is included.");
      setReview({ recipient, base, quote, destination });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Check the payment.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const sent = review.quote
        ? await sendRoute(account, chain, review.quote)
        : await sendNative(account, chain, review.recipient, review.base);
      setDone(sent);
      setReview(null);
      setTo("");
      setAmount("");
      onSent(sent);
    } catch (caught) {
      setError(explainSendError(caught));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="panel">
        <p className="ok">Sent on {chain.name}.</p>
        {chain.explorer && <a href={explorerTx(chain, done.txHash)}>{done.txHash}</a>}
        <ReceiptView receipt={{ ...done.receipt, txHash: done.txHash }} />
        <button className="ghost" type="button" onClick={() => setDone(null)}>New payment</button>
      </div>
    );
  }

  if (review?.quote) {
    const quote = review.quote;
    return (
      <div className="panel">
        <p>Send {formatAmount(review.base, chain.decimals)} {chain.symbol} from {chain.name} to {review.destination.name}</p>
        <code>{review.recipient}</code>
        <p>About {formatAmount(quote.toAmount, review.destination.decimals)} {review.destination.symbol} arrives, at least {formatAmount(quote.toAmountMin, review.destination.decimals)}.</p>
        <p className="small">Public bridge {quote.tool}. Contract {quote.routeTo}. Both chains record the transfer. ML-DSA-65 signs the payment first. The payment hash stays on this device until you copy the receipt.</p>
        {quote.kind === "bitcoin" && <p className="small">This spends {formatAmount(quote.leaving, chain.decimals)} {chain.symbol}, including the miner fee.</p>}
        {quote.extras?.map((extra) => (
          <p className="small" key={extra.address}>Also sends {formatAmount(extra.amount, chain.decimals)} {chain.symbol} to {extra.address}.</p>
        ))}
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button className="ghost" type="button" onClick={() => setReview(null)} disabled={busy}>Back</button>
          <button className="button" type="button" onClick={confirm} disabled={busy}>{busy ? "Sending…" : "Sign and send"}</button>
        </div>
      </div>
    );
  }

  if (review) {
    return (
      <div className="panel">
        <p>Send {formatAmount(review.base, chain.decimals)} {chain.symbol} to</p>
        <code>{review.recipient}</code>
        <p className="small">ML-DSA-65 signs the payment. {chain.name} settles it with {chain.addressFormat === "solana" || chain.addressFormat === "algorand" ? "Ed25519" : "secp256k1"}.</p>
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button className="ghost" type="button" onClick={() => setReview(null)} disabled={busy}>Back</button>
          <button className="button" type="button" onClick={confirm} disabled={busy}>{busy ? "Sending…" : "Sign and send"}</button>
        </div>
      </div>
    );
  }

  return (
    <form className="panel" onSubmit={prepare}>
      {destinations.length > 0 && (
        <label className="field">
          <span>Destination</span>
          <select value={destinationId} onChange={(event) => setDestinationId(event.target.value)}>
            <option value="">This chain</option>
            {destinations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      )}
      <label className="field"><span>To</span><input value={to} autoComplete="off" spellCheck={false} onChange={(event) => setTo(event.target.value)} /></label>
      <label className="field"><span>Amount ({chain.symbol})</span><input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      {error && <p className="error">{error}</p>}
      {chain.network === "testnet" && balance === 0n && (
        <p className="small">This address has no test coins yet. Open Receive and use a faucet. Leave enough for the network fee.</p>
      )}
      <button className="button" type="submit" disabled={busy}>{busy ? "Finding a route…" : "Review"}</button>
    </form>
  );
}

function Receive({ chain }) {
  return (
    <div className="panel">
      <p className="small">Share this {chain.name} address. Incoming coins stay {chain.name}'s own asset. The next send from here carries ML-DSA-65. The post-quantum key is not the receive address.</p>
      <p className="small muted">Settlement key: {chain.addressFormat === "solana" || chain.addressFormat === "algorand" ? "Ed25519" : "secp256k1"}.</p>
      {chain.faucets?.map((item, index) => (
        <a key={item.href} className={index === 0 ? "button" : "ghost"} href={item.href} target="_blank" rel="noreferrer">{item.label}</a>
      ))}
      {chain.faucetNote && <p className="small">{chain.faucetNote}</p>}
    </div>
  );
}

function AddChain({ onSave, network }) {
  const [form, setForm] = useState({ name: "", chainId: "", symbol: "", decimals: "18", rpc: "", explorer: "" });
  const [error, setError] = useState("");

  function update(key, value) {
    setForm({ ...form, [key]: value });
  }

  function submit(event) {
    event.preventDefault();
    try {
      onSave(parseCustomChain(form, network));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Check the chain.");
    }
  }

  return (
    <form className="panel" onSubmit={submit}>
      <p className="small">{network === "testnet" ? "Any EVM testnet." : "Any EVM chain."} The wallet uses your existing EVM key and attaches ML-DSA-65 to each payment.</p>
      {[
        ["name", "Name"],
        ["chainId", "Chain ID"],
        ["symbol", "Symbol"],
        ["decimals", "Decimals"],
        ["rpc", "HTTPS RPC"],
        ["explorer", "Explorer URL"],
      ].map(([key, label]) => (
        <label className="field" key={key}>
          <span>{label}</span>
          <input value={form[key]} onChange={(event) => update(key, event.target.value)} />
        </label>
      ))}
      {error && <p className="error">{error}</p>}
      <button className="button" type="submit">Save chain</button>
    </form>
  );
}

function VerifyBox() {
  const [text, setText] = useState("");
  const [result, setResult] = useState(null);

  function check(event) {
    event.preventDefault();
    try {
      setResult(verifyPayment(JSON.parse(text)));
    } catch {
      setResult({ ok: false, reason: "Paste the receipt JSON." });
    }
  }

  return (
    <form className="panel" onSubmit={check}>
      <label className="field"><span>Payment receipt</span><textarea value={text} spellCheck={false} onChange={(event) => setText(event.target.value)} /></label>
      <button className="button" type="submit">Check signature</button>
      {result && !result.ok && <p className="error">{result.reason}</p>}
      {result?.ok && (
        <div className="receipt">
          <p className="ok">ML-DSA-65 signature matches. The classical key controls {result.boundAddress}.</p>
          <p className="small">{result.payment.amount} base units on {result.payment.chain} to {result.payment.to}</p>
          <p className="identity">{result.commitment}</p>
        </div>
      )}
    </form>
  );
}

function ReceiptView({ receipt }) {
  const [copied, setCopied] = useState(false);
  const json = JSON.stringify(receipt, null, 2);
  return (
    <div className="receipt">
      <div className="top">
        <strong>Receipt</strong>
        <button className="ghost" type="button" onClick={() => copyText(json).then(() => setCopied(true))}>{copied ? "Copied" : "Copy"}</button>
      </div>
      <p className="identity">{receipt.commitment}</p>
      <p className="small muted">This hash stays on this device until you copy the receipt. A chain transfer is public on that chain.</p>
      <pre>{json}</pre>
    </div>
  );
}

function History({ items }) {
  if (items.length === 0) return null;
  return (
    <div className="panel">
      <p className="small muted">Signed on this device</p>
      {items.slice(0, 5).map((item) => (
        <div className="receipt" key={item.signature}>
          <p className="small">{item.payment.amount} base units to {item.payment.to}</p>
          {item.txHash && <p className="identity">{item.txHash}</p>}
        </div>
      ))}
    </div>
  );
}
