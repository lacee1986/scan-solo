import { isCurrencyCode, toCurrencyCode, type CurrencyCode } from "./currency.ts";

/**
 * All money in this app is stored as integer minor units of its own currency
 * ("cents"): EUR 4.50 -> 450, USD 4.50 -> 450, HUF 1500 Ft -> 150000. Receipts
 * keep the currency they were paid in, so any total that spans receipts has to
 * be converted to a single currency before it is summed.
 */
export interface FxRates {
  hufPerEur: number;
  base?: CurrencyCode;
  rates?: Partial<Record<CurrencyCode, number>>;
}

export const DEFAULT_HUF_PER_EUR = 400;

/** Approximate fallback units per 1 EUR when FX_RATES is not explicitly configured. */
export const DEFAULT_RATES_PER_EUR: Record<CurrencyCode, number> = {
  EUR: 1,
  HUF: DEFAULT_HUF_PER_EUR,
  USD: 1.08,
  GBP: 0.85,
  PLN: 4.3,
  CHF: 0.95,
  CZK: 25,
  RON: 5.0,
  CAD: 1.48,
  AUD: 1.65,
  SEK: 11.4,
  NOK: 11.6,
  DKK: 7.46,
};

export const DEFAULT_FX_RATES: FxRates = { hufPerEur: DEFAULT_HUF_PER_EUR };

function resolveRate(code: CurrencyCode, pivot: CurrencyCode, rates: FxRates): number {
  if (code === pivot) return 1;

  const customRate = rates.rates?.[code];
  if (typeof customRate === "number" && Number.isFinite(customRate) && customRate > 0) {
    return customRate;
  }

  const hufPerEur = rates.hufPerEur > 0 ? rates.hufPerEur : DEFAULT_HUF_PER_EUR;
  const eurRate = (c: CurrencyCode): number => (c === "HUF" ? hufPerEur : DEFAULT_RATES_PER_EUR[c]);

  if (pivot === "EUR") {
    return eurRate(code);
  }
  return eurRate(code) / eurRate(pivot);
}

/** Pure conversion, usable on the client. Pass rates in from the API response. */
export function convertCents(
  cents: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: FxRates = DEFAULT_FX_RATES
): number {
  if (!Number.isFinite(cents)) return 0;
  if (from === to) return Math.round(cents);

  const pivot: CurrencyCode = rates.base ?? "EUR";
  const fromRate = resolveRate(from, pivot, rates);
  const toRate = resolveRate(to, pivot, rates);
  return Math.round((cents / fromRate) * toRate);
}

/** The currency every cross-receipt total (spend, budgets) is reported in. */
export function getBaseCurrency(): CurrencyCode {
  return toCurrencyCode(process.env.BASE_CURRENCY, "EUR");
}

/**
 * Optional secondary display currency (off by default). When configured and
 * different from BASE_CURRENCY, totals can show an approximate equivalent.
 */
export function getSecondaryCurrency(): CurrencyCode | null {
  const raw = process.env.SECONDARY_CURRENCY?.trim().toUpperCase();
  if (!raw || !isCurrencyCode(raw)) return null;
  return raw === getBaseCurrency() ? null : raw;
}

/**
 * Server-side rates. Static by design: the app is offline-first on a NAS, so
 * rates are configured constants (`FX_RATES` and/or legacy `HUF_PER_EUR`) rather
 * than a live feed.
 */
export function getFxRates(): FxRates {
  const base = getBaseCurrency();
  const parsedHuf = Number.parseFloat(process.env.HUF_PER_EUR ?? "");
  const hufPerEur = Number.isFinite(parsedHuf) && parsedHuf > 0 ? parsedHuf : DEFAULT_HUF_PER_EUR;

  const rates: Partial<Record<CurrencyCode, number>> = {};
  const rawRates = process.env.FX_RATES?.trim();
  if (rawRates) {
    for (const entry of rawRates.split(",")) {
      const [rawCode, rawVal] = entry.split(":").map((part) => part.trim());
      if (!rawCode || !rawVal) continue;
      const upper = rawCode.toUpperCase();
      if (!isCurrencyCode(upper) || upper === base) continue;
      const val = Number.parseFloat(rawVal);
      if (Number.isFinite(val) && val > 0) {
        rates[upper] = val;
      }
    }
  }

  // Legacy HUF_PER_EUR compatibility when BASE_CURRENCY is EUR.
  if (base === "EUR" && Number.isFinite(parsedHuf) && parsedHuf > 0 && rates.HUF === undefined) {
    rates.HUF = parsedHuf;
  }

  return Object.keys(rates).length > 0 || base !== "EUR"
    ? { hufPerEur, base, rates }
    : { hufPerEur };
}
