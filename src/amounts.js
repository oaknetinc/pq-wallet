export function parseAmount(input, decimals) {
  const text = String(input ?? "").trim();
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error("Enter an amount.");
  const [whole, frac = ""] = text.split(".");
  if (frac.length > decimals) throw new Error("Too many decimal places.");
  const scale = 10n ** BigInt(decimals);
  const base = BigInt(whole) * scale + BigInt(frac.padEnd(decimals, "0") || "0");
  if (base <= 0n) throw new Error("Amount must be greater than zero.");
  return base;
}

export function formatAmount(base, decimals) {
  const value = typeof base === "bigint" ? base : BigInt(base);
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString();
  if (decimals === 0) return `${negative ? "-" : ""}${digits}`;
  const padded = digits.padStart(decimals + 1, "0");
  const whole = padded.slice(0, -decimals);
  const frac = padded.slice(-decimals).replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}
