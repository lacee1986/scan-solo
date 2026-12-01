import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  convertCents,
  DEFAULT_HUF_PER_EUR,
  getBaseCurrency,
  getFxRates,
  getSecondaryCurrency,
} from "./fx.ts";

const RATES = { hufPerEur: 400 };

describe("convertCents", () => {
  it("leaves amounts in the same currency untouched", () => {
    assert.equal(convertCents(1250, "EUR", "EUR", RATES), 1250);
    assert.equal(convertCents(150000, "HUF", "HUF", RATES), 150000);
    assert.equal(convertCents(999, "USD", "USD", RATES), 999);
  });

  it("converts EUR minor units to HUF minor units", () => {
    // €4.50 at 400 Ft/€ is 1800 Ft.
    assert.equal(convertCents(450, "EUR", "HUF", RATES), 180000);
  });

  it("converts HUF minor units back to EUR minor units", () => {
    assert.equal(convertCents(180000, "HUF", "EUR", RATES), 450);
  });

  it("rounds to whole minor units", () => {
    assert.equal(convertCents(100, "HUF", "EUR", RATES), 0);
    assert.equal(convertCents(333, "HUF", "EUR", RATES), 1);
  });

  it("falls back to the default rate when the configured rate is unusable", () => {
    assert.equal(convertCents(100, "EUR", "HUF", { hufPerEur: 0 }), 100 * DEFAULT_HUF_PER_EUR);
    assert.equal(convertCents(100, "EUR", "HUF", { hufPerEur: -7 }), 100 * DEFAULT_HUF_PER_EUR);
  });

  it("treats non-finite amounts as zero", () => {
    assert.equal(convertCents(Number.NaN, "EUR", "HUF", RATES), 0);
    assert.equal(convertCents(Number.POSITIVE_INFINITY, "HUF", "EUR", RATES), 0);
  });

  it("converts across configured multi-currency FX_RATES", () => {
    const usdBaseRates = {
      hufPerEur: DEFAULT_HUF_PER_EUR,
      base: "USD" as const,
      rates: { EUR: 0.92, GBP: 0.79 },
    };
    // €9.20 -> $10.00 at 0.92 EUR per 1 USD
    assert.equal(convertCents(920, "EUR", "USD", usdBaseRates), 1000);
    // $10.00 -> £7.90 at 0.79 GBP per 1 USD
    assert.equal(convertCents(1000, "USD", "GBP", usdBaseRates), 790);
  });
});

describe("environment configuration", () => {
  afterEach(() => {
    delete process.env.HUF_PER_EUR;
    delete process.env.FX_RATES;
    delete process.env.BASE_CURRENCY;
    delete process.env.SECONDARY_CURRENCY;
  });

  it("reads a valid HUF_PER_EUR rate from the environment", () => {
    process.env.HUF_PER_EUR = "412.5";
    assert.equal(getFxRates().hufPerEur, 412.5);
    assert.equal(getFxRates().rates?.HUF, 412.5);
  });

  it("ignores missing or invalid HUF_PER_EUR rates", () => {
    assert.equal(getFxRates().hufPerEur, DEFAULT_HUF_PER_EUR);

    for (const value of ["", "abc", "0", "-12"]) {
      process.env.HUF_PER_EUR = value;
      assert.equal(getFxRates().hufPerEur, DEFAULT_HUF_PER_EUR, `rate "${value}" should be rejected`);
    }
  });

  it("parses valid FX_RATES pairs and ignores malformed entries", () => {
    process.env.BASE_CURRENCY = "USD";
    process.env.FX_RATES = "eur:0.92, GBP:0.79, BAD:-5, XYZ:1.2, USD:2";
    const fx = getFxRates();
    assert.equal(fx.base, "USD");
    assert.deepEqual(fx.rates, { EUR: 0.92, GBP: 0.79 });
  });

  it("defaults base currency to EUR, accepts supported codes, and rejects unknown ones", () => {
    assert.equal(getBaseCurrency(), "EUR");

    process.env.BASE_CURRENCY = " huf ";
    assert.equal(getBaseCurrency(), "HUF");

    process.env.BASE_CURRENCY = "usd";
    assert.equal(getBaseCurrency(), "USD");

    process.env.BASE_CURRENCY = "XYZ";
    assert.equal(getBaseCurrency(), "EUR");
  });

  it("hides secondary currency by default and returns it only when opted in and distinct", () => {
    assert.equal(getSecondaryCurrency(), null);

    process.env.SECONDARY_CURRENCY = "EUR";
    assert.equal(getSecondaryCurrency(), null);

    process.env.SECONDARY_CURRENCY = " huf ";
    assert.equal(getSecondaryCurrency(), "HUF");

    process.env.BASE_CURRENCY = "USD";
    process.env.SECONDARY_CURRENCY = "gbp";
    assert.equal(getSecondaryCurrency(), "GBP");

    process.env.SECONDARY_CURRENCY = "INVALID";
    assert.equal(getSecondaryCurrency(), null);
  });
});
