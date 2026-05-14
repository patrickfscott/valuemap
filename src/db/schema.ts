import {
  pgTable,
  varchar,
  boolean,
  date,
  timestamp,
  serial,
  integer,
  doublePrecision,
  text,
  primaryKey,
  index,
} from "drizzle-orm/pg-core";

export const companies = pgTable(
  "companies",
  {
    cik: varchar("cik", { length: 16 }).primaryKey(),
    ticker: varchar("ticker", { length: 16 }).unique(),
    name: varchar("name", { length: 256 }).notNull(),
    sector: varchar("sector", { length: 128 }),
    industry: varchar("industry", { length: 128 }),
    inSp100: boolean("in_sp100").default(false).notNull(),
    last10kAccession: varchar("last_10k_accession", { length: 32 }),
    last10kDate: date("last_10k_date"),
    lastProcessedAt: timestamp("last_processed_at"),
  },
  (t) => ({
    tickerIdx: index("companies_ticker_idx").on(t.ticker),
    nameIdx: index("companies_name_idx").on(t.name),
  }),
);

export const supplierRelationships = pgTable(
  "supplier_relationships",
  {
    id: serial("id").primaryKey(),
    customerCik: varchar("customer_cik", { length: 16 })
      .references(() => companies.cik)
      .notNull(),
    supplierNameRaw: varchar("supplier_name_raw", { length: 256 }).notNull(),
    supplierCik: varchar("supplier_cik", { length: 16 }).references(
      () => companies.cik,
    ),
    supplierIsPublic: boolean("supplier_is_public").default(false).notNull(),
    confidenceScore: doublePrecision("confidence_score").notNull(),
    relationshipType: varchar("relationship_type", { length: 64 }).notNull(),
    excerpt: text("excerpt"),
    sourceSection: varchar("source_section", { length: 64 }),
    sourceAccession: varchar("source_accession", { length: 32 }),
    sourceUrl: varchar("source_url", { length: 512 }),
    filingDate: date("filing_date"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({
    customerIdx: index("rel_customer_idx").on(t.customerCik),
    supplierIdx: index("rel_supplier_idx").on(t.supplierCik),
  }),
);

export const filingsProcessed = pgTable(
  "filings_processed",
  {
    cik: varchar("cik", { length: 16 }).notNull(),
    accessionNumber: varchar("accession_number", { length: 32 }).notNull(),
    filingType: varchar("filing_type", { length: 16 }).notNull(),
    processedAt: timestamp("processed_at").defaultNow().notNull(),
    extractionStatus: varchar("extraction_status", { length: 32 }).notNull(),
    errorMessage: text("error_message"),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.cik, t.accessionNumber] }),
  }),
);

export const unresolvedSuppliers = pgTable(
  "unresolved_suppliers",
  {
    id: serial("id").primaryKey(),
    nameRaw: varchar("name_raw", { length: 256 }).unique().notNull(),
    occurrenceCount: integer("occurrence_count").default(1).notNull(),
    firstSeenAt: timestamp("first_seen_at").defaultNow().notNull(),
  },
);

export type Company = typeof companies.$inferSelect;
export type NewCompany = typeof companies.$inferInsert;
export type SupplierRelationship = typeof supplierRelationships.$inferSelect;
export type NewSupplierRelationship =
  typeof supplierRelationships.$inferInsert;
