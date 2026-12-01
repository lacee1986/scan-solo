import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { getTableColumns, getTableName } from "drizzle-orm";
import * as schema from "./schema";
import { isAlcoholProductName } from "@/lib/product-categories";
import fs from "fs";
import path from "path";

function resolveDataDirs(): { dataDir: string; receiptsDir: string } {
  const configured = process.env.DATA_DIR?.trim();
  const fallback = path.join(process.cwd(), "data");

  if (configured) {
    try {
      if (!fs.existsSync(configured)) {
        fs.mkdirSync(configured, { recursive: true });
      }
      const receipts = path.join(configured, "receipts");
      if (!fs.existsSync(receipts)) {
        fs.mkdirSync(receipts, { recursive: true });
      }
      return { dataDir: configured, receiptsDir: receipts };
    } catch {
      console.warn(`Configured DATA_DIR "${configured}" is not accessible; falling back to "${fallback}"`);
    }
  }

  if (!fs.existsSync(fallback)) {
    fs.mkdirSync(fallback, { recursive: true });
  }
  const receipts = path.join(fallback, "receipts");
  if (!fs.existsSync(receipts)) {
    fs.mkdirSync(receipts, { recursive: true });
  }
  return { dataDir: fallback, receiptsDir: receipts };
}

const { dataDir: DATA_DIR, receiptsDir: RECEIPTS_DIR } = resolveDataDirs();

const dbPath = path.join(DATA_DIR, "grocery.db");

// Use file URL for @libsql/client
const client = createClient({
  url: `file:${dbPath.replace(/\\/g, "/")}`,
});

export const db = drizzle(client, { schema });
export { DATA_DIR, RECEIPTS_DIR };

const DEFAULT_CATEGORIES = [
  { id: "cat-dairy", name: "Dairy & Eggs", icon: "🥛" },
  { id: "cat-meat", name: "Meat & Seafood", icon: "🥩" },
  { id: "cat-produce", name: "Produce & Fruit", icon: "🍏" },
  { id: "cat-bakery", name: "Bakery & Bread", icon: "🍞" },
  { id: "cat-pantry", name: "Pantry & Staples", icon: "🥫" },
  { id: "cat-frozen", name: "Frozen Foods", icon: "🧊" },
  { id: "cat-snacks", name: "Snacks & Sweets", icon: "🍫" },
  { id: "cat-drinks", name: "Beverages & Soft Drinks", icon: "🥤" },
  { id: "cat-alcohol", name: "Alcohol", icon: "🍷" },
  { id: "cat-household", name: "Household & Cleaning", icon: "🧹" },
  { id: "cat-personal", name: "Personal Care", icon: "🧴" },
  { id: "cat-other", name: "Other / General", icon: "🛒" },
];

/** Category assigned when nothing better is known. Referenced by the API routes. */
export const FALLBACK_CATEGORY_ID = "cat-other";

const SCHEMA_TABLES = [
  schema.categories,
  schema.products,
  schema.productAliases,
  schema.receipts,
  schema.lineItems,
  schema.budgets,
  schema.shoppingItems,
];

/**
 * Columns an earlier build created under the wrong name. `CREATE TABLE IF NOT
 * EXISTS` cannot reshape a table that already exists, so a database created by
 * that build keeps the broken column through every redeploy and fails at query
 * time instead.
 */
const LEGACY_COLUMN_RENAMES = [{ table: "receipts", from: "totalCents", to: "total_cents" }];

async function migrateAlcoholProducts(): Promise<void> {
  const drinkProducts = await client.execute({
    sql: "SELECT id, canonical_name FROM products WHERE category_id = ?",
    args: ["cat-drinks"],
  });

  for (const product of drinkProducts.rows) {
    if (!isAlcoholProductName(String(product.canonical_name || ""))) continue;

    await client.execute({
      sql: "UPDATE products SET category_id = ? WHERE id = ? AND category_id = ?",
      args: ["cat-alcohol", String(product.id), "cat-drinks"],
    });
  }
}

async function columnsOf(table: string): Promise<Set<string>> {
  const info = await client.execute(`PRAGMA table_info(${table})`);
  return new Set(info.rows.map((row) => String(row.name)));
}

async function migrateSchema(): Promise<void> {
  for (const { table, from, to } of LEGACY_COLUMN_RENAMES) {
    const columns = await columnsOf(table);
    if (columns.has(from) && !columns.has(to)) {
      console.warn(`Migrating legacy column ${table}.${from} to ${to}`);
      await client.execute(`ALTER TABLE ${table} RENAME COLUMN ${from} TO ${to}`);
    }
  }

  // Multi-photo receipts: existing rows only have image_path; backfill image_paths.
  const receiptColumns = await columnsOf("receipts");
  if (!receiptColumns.has("image_paths")) {
    console.warn("Adding receipts.image_paths for multi-photo support");
    await client.execute("ALTER TABLE receipts ADD COLUMN image_paths TEXT");
  }

  const legacyImageRows = await client.execute(
    "SELECT id, image_path FROM receipts WHERE image_paths IS NULL OR image_paths = ''"
  );
  for (const row of legacyImageRows.rows) {
    const id = String(row.id);
    const imagePath = String(row.image_path || "").trim();
    if (!imagePath) continue;
    await client.execute({
      sql: "UPDATE receipts SET image_paths = ? WHERE id = ?",
      args: [JSON.stringify([imagePath]), id],
    });
  }

  // Enforce uniqueness when store or category_id is NULL (SQLite treats NULLs as distinct in UNIQUE constraints).
  await client.executeMultiple(`
    DELETE FROM product_aliases
    WHERE store IS NULL
      AND rowid NOT IN (
        SELECT MAX(rowid) FROM product_aliases WHERE store IS NULL GROUP BY alias_text
      );

    DELETE FROM budgets
    WHERE category_id IS NULL
      AND rowid NOT IN (
        SELECT MAX(rowid) FROM budgets WHERE category_id IS NULL GROUP BY month
      );

    CREATE UNIQUE INDEX IF NOT EXISTS alias_null_store_idx ON product_aliases(alias_text) WHERE store IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS budget_overall_month_idx ON budgets(month) WHERE category_id IS NULL;
  `);

  // Report any remaining drift loudly; otherwise it only shows up as a failed query.
  for (const table of SCHEMA_TABLES) {
    const name = getTableName(table);
    const actual = await columnsOf(name);
    const missing = Object.values(getTableColumns(table))
      .map((column) => column.name)
      .filter((column) => !actual.has(column));

    if (missing.length > 0) {
      console.error(
        `Database table "${name}" is missing column(s): ${missing.join(", ")}. ` +
          `Queries against it will fail until the table is altered manually.`
      );
    }
  }
}

/**
 * A bind mount owned by a different uid leaves the process able to read the
 * database but not write it, which otherwise shows up only as saves that appear
 * to succeed and then vanish.
 */
function assertDataDirWritable(): void {
  for (const dir of [DATA_DIR, RECEIPTS_DIR]) {
    try {
      fs.accessSync(dir, fs.constants.W_OK);
    } catch {
      throw new Error(
        `Data directory "${dir}" is not writable by uid ${process.getuid?.() ?? "unknown"}. ` +
          `Check the ownership of the mounted volume on the host.`
      );
    }
  }
}

async function initializeDatabase(): Promise<void> {
  assertDataDirWritable();

  await client.executeMultiple(`
      PRAGMA foreign_keys = ON;
      -- Deliberately not switching to WAL: the data directory can live on a
      -- network share during development, where WAL's shared-memory file fails.
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        icon TEXT
      );

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        canonical_name TEXT NOT NULL UNIQUE,
        category_id TEXT REFERENCES categories(id),
        default_unit TEXT,
        size_amount REAL,
        size_unit TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS product_aliases (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        alias_text TEXT NOT NULL,
        store TEXT,
        UNIQUE (alias_text, store)
      );

      CREATE TABLE IF NOT EXISTS receipts (
        id TEXT PRIMARY KEY,
        store TEXT,
        purchased_at TEXT,
        currency TEXT NOT NULL DEFAULT 'EUR',
        total_cents INTEGER,
        image_path TEXT NOT NULL,
        image_paths TEXT,
        status TEXT NOT NULL DEFAULT 'processing',
        raw_extraction TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS line_items (
        id TEXT PRIMARY KEY,
        receipt_id TEXT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
        product_id TEXT REFERENCES products(id),
        raw_text TEXT NOT NULL,
        quantity REAL NOT NULL DEFAULT 1,
        unit TEXT,
        unit_price_cents INTEGER,
        line_total_cents INTEGER NOT NULL,
        discount_cents INTEGER NOT NULL DEFAULT 0,
        position INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS budgets (
        id TEXT PRIMARY KEY,
        category_id TEXT REFERENCES categories(id),
        month TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        UNIQUE (category_id, month)
      );

      CREATE TABLE IF NOT EXISTS shopping_items (
        id TEXT PRIMARY KEY,
        product_id TEXT REFERENCES products(id),
        name TEXT NOT NULL,
        category_id TEXT REFERENCES categories(id),
        quantity REAL NOT NULL DEFAULT 1,
        unit TEXT,
        is_completed INTEGER NOT NULL DEFAULT 0,
        estimated_price_cents INTEGER,
        target_store TEXT,
        notes TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS line_items_receipt_idx ON line_items(receipt_id);
      CREATE INDEX IF NOT EXISTS line_items_product_idx ON line_items(product_id);
      CREATE INDEX IF NOT EXISTS receipts_purchased_at_idx ON receipts(purchased_at);
      CREATE INDEX IF NOT EXISTS product_aliases_text_idx ON product_aliases(alias_text);
      CREATE INDEX IF NOT EXISTS budgets_month_idx ON budgets(month);
      CREATE INDEX IF NOT EXISTS shopping_items_completed_idx ON shopping_items(is_completed);
      CREATE INDEX IF NOT EXISTS shopping_items_product_idx ON shopping_items(product_id);
    `);

  await migrateSchema();

  // Upsert on every startup so newly introduced defaults also reach existing
  // databases; the previous count-only seed could never add later categories.
  for (const cat of DEFAULT_CATEGORIES) {
    await client.execute({
      sql: `INSERT INTO categories (id, name, icon) VALUES (?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET name = excluded.name, icon = excluded.icon`,
      args: [cat.id, cat.name, cat.icon],
    });
  }

  // Reclassify obvious existing alcohol products that were previously forced
  // into the combined drinks category. Ambiguous names are left untouched.
  await migrateAlcoholProducts();
}

let initPromise: Promise<void> | null = null;

/**
 * Creates tables/indexes and seeds categories once per process. Concurrent
 * callers share one promise; a failure is surfaced to the caller and retried on
 * the next request rather than leaving the process in a half-initialized state.
 */
export function ensureDbInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = initializeDatabase().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

/**
 * Entry point for every route handler.
 *
 * `foreign_keys` is a per-connection setting and the libsql client drops its
 * connection whenever a transaction runs, so it has to be re-asserted per
 * request instead of only at startup — otherwise `ON DELETE CASCADE` silently
 * stops working.
 */
export async function prepareDb(): Promise<void> {
  await ensureDbInitialized();
  await client.execute("PRAGMA foreign_keys = ON");
}
