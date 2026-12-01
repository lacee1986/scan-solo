import { sqliteTable, text, integer, real, uniqueIndex } from "drizzle-orm/sqlite-core";

export const categories = sqliteTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  icon: text("icon"),
});

export const products = sqliteTable("products", {
  id: text("id").primaryKey(),
  canonicalName: text("canonical_name").notNull().unique(),
  categoryId: text("category_id").references(() => categories.id),
  defaultUnit: text("default_unit"), // 'kg' | 'l' | 'piece'
  sizeAmount: real("size_amount"), // e.g. 2 for 2L milk
  sizeUnit: text("size_unit"), // 'kg' | 'g' | 'l' | 'ml' | 'piece'
  createdAt: text("created_at").notNull(),
});

export const productAliases = sqliteTable(
  "product_aliases",
  {
    id: text("id").primaryKey(),
    productId: text("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    aliasText: text("alias_text").notNull(), // raw receipt line text (uppercased/trimmed)
    store: text("store"), // optional store name
  },
  (table) => [
    uniqueIndex("alias_store_idx").on(table.aliasText, table.store),
  ]
);

export const receipts = sqliteTable("receipts", {
  id: text("id").primaryKey(),
  store: text("store"),
  purchasedAt: text("purchased_at"), // YYYY-MM-DD
  currency: text("currency").notNull().default("EUR"), // 'EUR' | 'HUF'
  totalCents: integer("total_cents"),
  imagePath: text("image_path").notNull(), // first photo filename under data/receipts/
  imagePaths: text("image_paths"), // JSON array of all photo filenames (ordered top→bottom)
  status: text("status").notNull().default("processing"), // 'processing' | 'needs_review' | 'confirmed' | 'failed'
  rawExtraction: text("raw_extraction"), // JSON string from Gemini
  errorMessage: text("error_message"),
  createdAt: text("created_at").notNull(),
});

export const lineItems = sqliteTable("line_items", {
  id: text("id").primaryKey(),
  receiptId: text("receipt_id").notNull().references(() => receipts.id, { onDelete: "cascade" }),
  productId: text("product_id").references(() => products.id),
  rawText: text("raw_text").notNull(),
  quantity: real("quantity").notNull().default(1),
  unit: text("unit"),
  unitPriceCents: integer("unit_price_cents"),
  lineTotalCents: integer("line_total_cents").notNull(),
  discountCents: integer("discount_cents").notNull().default(0),
  position: integer("position").notNull(),
});

export const budgets = sqliteTable(
  "budgets",
  {
    id: text("id").primaryKey(),
    categoryId: text("category_id").references(() => categories.id), // NULL = overall monthly budget
    month: text("month").notNull(), // 'YYYY-MM'
    amountCents: integer("amount_cents").notNull(),
  },
  (table) => [
    uniqueIndex("budget_cat_month_idx").on(table.categoryId, table.month),
  ]
);

export const shoppingItems = sqliteTable("shopping_items", {
  id: text("id").primaryKey(),
  productId: text("product_id").references(() => products.id),
  name: text("name").notNull(),
  categoryId: text("category_id").references(() => categories.id),
  quantity: real("quantity").notNull().default(1),
  unit: text("unit"),
  isCompleted: integer("is_completed", { mode: "boolean" }).notNull().default(false),
  estimatedPriceCents: integer("estimated_price_cents"),
  targetStore: text("target_store"),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
});
