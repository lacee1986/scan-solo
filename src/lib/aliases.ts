export interface AliasRecord {
  aliasText: string;
  store: string | null;
  productId: string;
}

/**
 * Receipt lines are printed inconsistently (padding, double spaces, casing), so
 * both alias writes and alias lookups must go through this single normalizer or
 * learned aliases will never match again.
 */
export function normalizeAliasText(rawText: string): string {
  return rawText.trim().replace(/\s+/g, " ").toUpperCase();
}

function normalizeStore(store: string | null | undefined): string {
  return store ? store.trim().toUpperCase() : "";
}

/**
 * Index of learned aliases that resolves a raw receipt line to a product,
 * preferring the most specific match: same store, then store-agnostic, then an
 * alias learned at any other store.
 */
export class AliasIndex {
  private readonly byTextAndStore = new Map<string, string>();
  private readonly byTextWithoutStore = new Map<string, string>();
  private readonly byTextAnyStore = new Map<string, string>();

  constructor(aliases: AliasRecord[]) {
    for (const alias of aliases) {
      const text = normalizeAliasText(alias.aliasText);
      const store = normalizeStore(alias.store);

      if (store) {
        this.byTextAndStore.set(`${text}\u0000${store}`, alias.productId);
      } else {
        this.byTextWithoutStore.set(text, alias.productId);
      }
      if (!this.byTextAnyStore.has(text)) {
        this.byTextAnyStore.set(text, alias.productId);
      }
    }
  }

  resolve(rawText: string, store: string | null | undefined): string | null {
    const text = normalizeAliasText(rawText);
    const storeKey = normalizeStore(store);

    return (
      (storeKey ? this.byTextAndStore.get(`${text}\u0000${storeKey}`) : undefined) ??
      this.byTextWithoutStore.get(text) ??
      this.byTextAnyStore.get(text) ??
      null
    );
  }
}
