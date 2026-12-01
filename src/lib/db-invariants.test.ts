import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

interface SqlRunner {
  executeMultiple(sql: string): Promise<void>;
  execute(sql: string, args?: (string | number | null)[]): Promise<Array<Record<string, unknown>>>;
  close(): void;
}

interface NodeSqliteStatement {
  all(...params: (string | number | null)[]): Array<Record<string, unknown>>;
  run(...params: (string | number | null)[]): unknown;
}

interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatement;
  close(): void;
}

interface NodeSqliteModule {
  DatabaseSync: new (location: string) => NodeSqliteDatabase;
}

async function createTestRunner(): Promise<SqlRunner> {
  try {
    const { createClient } = await import("@libsql/client");
    const dbFile = path.join(
      os.tmpdir(),
      `grocery-test-${Date.now()}-${Math.random().toString(16).slice(2)}.db`
    );
    const client = createClient({ url: `file:${dbFile.replace(/\\/g, "/")}` });
    await client.execute("SELECT 1");

    return {
      async executeMultiple(sql) {
        await client.executeMultiple(sql);
      },
      async execute(sql, args = []) {
        const res = await client.execute({ sql, args });
        return res.rows.map((row) => ({ ...row }));
      },
      close() {
        client.close();
        fs.rmSync(dbFile, { force: true });
      },
    };
  } catch {
    // Host environments without the platform-specific @libsql native binary (e.g. Windows SMB share)
    // fall back to Node's built-in SQLite engine.
    const sqliteSpecifier = "node:sqlite";
    const sqliteMod = (await import(sqliteSpecifier)) as NodeSqliteModule;
    const db = new sqliteMod.DatabaseSync(":memory:");

    return {
      async executeMultiple(sql) {
        db.exec(sql);
      },
      async execute(sql, args = []) {
        const stmt = db.prepare(sql);
        if (/^\s*SELECT\b/i.test(sql)) {
          return stmt.all(...args);
        }
        stmt.run(...args);
        return [];
      },
      close() {
        db.close();
      },
    };
  }
}

describe("SQLite schema and query invariants", () => {
  it("enforces partial unique indexes, alias updates, and newest-first inventory ordering", async () => {
    const runner = await createTestRunner();

    try {
      await runner.executeMultiple(`
        PRAGMA foreign_keys = ON;

        CREATE TABLE products (
          id TEXT PRIMARY KEY,
          canonical_name TEXT NOT NULL UNIQUE
        );

        CREATE TABLE product_aliases (
          id TEXT PRIMARY KEY,
          product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
          alias_text TEXT NOT NULL,
          store TEXT,
          UNIQUE (alias_text, store)
        );

        CREATE UNIQUE INDEX alias_null_store_idx ON product_aliases(alias_text) WHERE store IS NULL;

        CREATE TABLE budgets (
          id TEXT PRIMARY KEY,
          category_id TEXT,
          month TEXT NOT NULL,
          amount_cents INTEGER NOT NULL,
          UNIQUE (category_id, month)
        );

        CREATE UNIQUE INDEX budget_overall_month_idx ON budgets(month) WHERE category_id IS NULL;

        CREATE TABLE receipts (
          id TEXT PRIMARY KEY,
          store TEXT,
          purchased_at TEXT,
          status TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE line_items (
          id TEXT PRIMARY KEY,
          receipt_id TEXT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
          product_id TEXT REFERENCES products(id),
          raw_text TEXT NOT NULL
        );
      `);

      await runner.execute("INSERT INTO products (id, canonical_name) VALUES (?, ?)", ["p1", "Milk 1L"]);
      await runner.execute("INSERT INTO products (id, canonical_name) VALUES (?, ?)", ["p2", "Milk 2L"]);

      // Alias correction overwrites product_id instead of ignoring conflict
      await runner.execute(
        "INSERT INTO product_aliases (id, product_id, alias_text, store) VALUES (?, ?, ?, ?)",
        ["a1", "p1", "MILK", "Lidl"]
      );
      await runner.execute(
        `INSERT INTO product_aliases (id, product_id, alias_text, store) VALUES (?, ?, ?, ?)
         ON CONFLICT(alias_text, store) DO UPDATE SET product_id = excluded.product_id`,
        ["a2", "p2", "MILK", "Lidl"]
      );
      const aliasRows = await runner.execute(
        "SELECT product_id FROM product_aliases WHERE alias_text = ? AND store = ?",
        ["MILK", "Lidl"]
      );
      assert.equal(aliasRows[0]?.product_id, "p2");

      // Partial unique index blocks duplicate NULL-store aliases
      await runner.execute(
        "INSERT INTO product_aliases (id, product_id, alias_text, store) VALUES (?, ?, ?, NULL)",
        ["a3", "p1", "GENERIC BREAD"]
      );
      await assert.rejects(() =>
        runner.execute(
          "INSERT INTO product_aliases (id, product_id, alias_text, store) VALUES (?, ?, ?, NULL)",
          ["a4", "p2", "GENERIC BREAD"]
        )
      );

      // Partial unique index blocks duplicate overall monthly budgets (category_id IS NULL)
      await runner.execute(
        "INSERT INTO budgets (id, category_id, month, amount_cents) VALUES (?, NULL, ?, ?)",
        ["b1", "2026-09", 50000]
      );
      await assert.rejects(() =>
        runner.execute(
          "INSERT INTO budgets (id, category_id, month, amount_cents) VALUES (?, NULL, ?, ?)",
          ["b2", "2026-09", 60000]
        )
      );

      // Inventory join returns newest confirmed purchase first for repeat items
      await runner.execute(
        "INSERT INTO receipts (id, store, purchased_at, status, created_at) VALUES (?, ?, ?, ?, ?)",
        ["r-old", "Lidl", "2026-09-01", "confirmed", "2026-09-01T10:00:00Z"]
      );
      await runner.execute(
        "INSERT INTO receipts (id, store, purchased_at, status, created_at) VALUES (?, ?, ?, ?, ?)",
        ["r-new", "Aldi", "2026-09-14", "confirmed", "2026-09-14T10:00:00Z"]
      );
      await runner.execute(
        "INSERT INTO line_items (id, receipt_id, product_id, raw_text) VALUES (?, ?, ?, ?)",
        ["li-old", "r-old", "p1", "MILK 1L"]
      );
      await runner.execute(
        "INSERT INTO line_items (id, receipt_id, product_id, raw_text) VALUES (?, ?, ?, ?)",
        ["li-new", "r-new", "p1", "MILK 1L"]
      );

      const invRows = await runner.execute(
        `SELECT r.purchased_at, r.store
         FROM line_items li
         INNER JOIN receipts r ON li.receipt_id = r.id
         WHERE r.status = 'confirmed' AND r.purchased_at >= ?
         ORDER BY r.purchased_at DESC, r.created_at DESC`,
        ["2026-09-01"]
      );
      assert.equal(invRows[0]?.purchased_at, "2026-09-14");
      assert.equal(invRows[0]?.store, "Aldi");
    } finally {
      runner.close();
    }
  });
});
