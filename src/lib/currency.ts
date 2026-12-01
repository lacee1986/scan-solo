export type CurrencyCode =
  | "EUR"
  | "USD"
  | "GBP"
  | "HUF"
  | "PLN"
  | "CHF"
  | "CZK"
  | "RON"
  | "CAD"
  | "AUD"
  | "SEK"
  | "NOK"
  | "DKK";

export const CURRENCY_CODES: CurrencyCode[] = [
  "EUR",
  "USD",
  "GBP",
  "HUF",
  "PLN",
  "CHF",
  "CZK",
  "RON",
  "CAD",
  "AUD",
  "SEK",
  "NOK",
  "DKK",
];

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  locale: string;
  decimals: 0 | 2;
  symbolPosition: "prefix" | "suffix";
  budgetStep: string;
  categoryBudgetStep: string;
  exampleBudget: string;
}

export const CURRENCY_META: Record<CurrencyCode, CurrencyMeta> = {
  EUR: {
    code: "EUR",
    symbol: "€",
    locale: "de-DE",
    decimals: 2,
    symbolPosition: "prefix",
    budgetStep: "10",
    categoryBudgetStep: "5",
    exampleBudget: "500",
  },
  USD: {
    code: "USD",
    symbol: "$",
    locale: "en-US",
    decimals: 2,
    symbolPosition: "prefix",
    budgetStep: "10",
    categoryBudgetStep: "5",
    exampleBudget: "600",
  },
  GBP: {
    code: "GBP",
    symbol: "£",
    locale: "en-GB",
    decimals: 2,
    symbolPosition: "prefix",
    budgetStep: "10",
    categoryBudgetStep: "5",
    exampleBudget: "450",
  },
  HUF: {
    code: "HUF",
    symbol: "Ft",
    locale: "hu-HU",
    decimals: 0,
    symbolPosition: "suffix",
    budgetStep: "1000",
    categoryBudgetStep: "500",
    exampleBudget: "150000",
  },
  PLN: {
    code: "PLN",
    symbol: "zł",
    locale: "pl-PL",
    decimals: 2,
    symbolPosition: "suffix",
    budgetStep: "50",
    categoryBudgetStep: "20",
    exampleBudget: "2000",
  },
  CHF: {
    code: "CHF",
    symbol: "CHF",
    locale: "de-CH",
    decimals: 2,
    symbolPosition: "prefix",
    budgetStep: "10",
    categoryBudgetStep: "5",
    exampleBudget: "500",
  },
  CZK: {
    code: "CZK",
    symbol: "Kč",
    locale: "cs-CZ",
    decimals: 2,
    symbolPosition: "suffix",
    budgetStep: "250",
    categoryBudgetStep: "100",
    exampleBudget: "12000",
  },
  RON: {
    code: "RON",
    symbol: "lei",
    locale: "ro-RO",
    decimals: 2,
    symbolPosition: "suffix",
    budgetStep: "50",
    categoryBudgetStep: "20",
    exampleBudget: "2500",
  },
  CAD: {
    code: "CAD",
    symbol: "CA$",
    locale: "en-CA",
    decimals: 2,
    symbolPosition: "prefix",
    budgetStep: "10",
    categoryBudgetStep: "5",
    exampleBudget: "700",
  },
  AUD: {
    code: "AUD",
    symbol: "A$",
    locale: "en-AU",
    decimals: 2,
    symbolPosition: "prefix",
    budgetStep: "10",
    categoryBudgetStep: "5",
    exampleBudget: "750",
  },
  SEK: {
    code: "SEK",
    symbol: "kr",
    locale: "sv-SE",
    decimals: 2,
    symbolPosition: "suffix",
    budgetStep: "100",
    categoryBudgetStep: "50",
    exampleBudget: "5000",
  },
  NOK: {
    code: "NOK",
    symbol: "kr",
    locale: "nb-NO",
    decimals: 2,
    symbolPosition: "suffix",
    budgetStep: "100",
    categoryBudgetStep: "50",
    exampleBudget: "5000",
  },
  DKK: {
    code: "DKK",
    symbol: "kr",
    locale: "da-DK",
    decimals: 2,
    symbolPosition: "suffix",
    budgetStep: "100",
    categoryBudgetStep: "50",
    exampleBudget: "3500",
  },
};

export function getCurrencyMeta(currency: CurrencyCode = "EUR"): CurrencyMeta {
  return CURRENCY_META[currency] ?? CURRENCY_META.EUR;
}

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === "string" && (CURRENCY_CODES as string[]).includes(value);
}

export function toCurrencyCode(value: unknown, fallback: CurrencyCode = "EUR"): CurrencyCode {
  if (typeof value !== "string") return fallback;
  const upper = value.trim().toUpperCase();
  return isCurrencyCode(upper) ? upper : fallback;
}

export function formatCurrency(cents: number, currency: CurrencyCode = "EUR"): string {
  const amount = (Number.isFinite(cents) ? cents : 0) / 100;
  if (currency === "HUF") {
    // Forint usually formatted without decimals or with standard format
    return new Intl.NumberFormat("hu-HU", {
      style: "currency",
      currency: "HUF",
      maximumFractionDigits: 0,
    }).format(amount);
  }

  if (currency === "EUR") {
    return new Intl.NumberFormat("de-DE", {
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: 2,
    }).format(amount);
  }

  const meta = getCurrencyMeta(currency);
  return new Intl.NumberFormat(meta.locale, {
    style: "currency",
    currency: meta.code,
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(amount);
}

/** Parses a numeric value or string into integer minor units ("cents"). */
export function toCents(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));
  return Number.isFinite(num) ? Math.round(num) : fallback;
}

/** Parses a positive finite number, falling back when missing or non-positive. */
export function toPositiveNumber(value: unknown, fallback = 1): number {
  const num = typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));
  return Number.isFinite(num) && num > 0 ? num : fallback;
}
