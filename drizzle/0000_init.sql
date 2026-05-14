CREATE TABLE IF NOT EXISTS "companies" (
  "cik" varchar(16) PRIMARY KEY NOT NULL,
  "ticker" varchar(16),
  "name" varchar(256) NOT NULL,
  "sector" varchar(128),
  "industry" varchar(128),
  "in_sp100" boolean DEFAULT false NOT NULL,
  "last_10k_accession" varchar(32),
  "last_10k_date" date,
  "last_processed_at" timestamp,
  CONSTRAINT "companies_ticker_unique" UNIQUE("ticker")
);

CREATE INDEX IF NOT EXISTS "companies_ticker_idx" ON "companies" ("ticker");
CREATE INDEX IF NOT EXISTS "companies_name_idx" ON "companies" ("name");

CREATE TABLE IF NOT EXISTS "supplier_relationships" (
  "id" serial PRIMARY KEY NOT NULL,
  "customer_cik" varchar(16) NOT NULL REFERENCES "companies"("cik"),
  "supplier_name_raw" varchar(256) NOT NULL,
  "supplier_cik" varchar(16) REFERENCES "companies"("cik"),
  "supplier_is_public" boolean DEFAULT false NOT NULL,
  "confidence_score" double precision NOT NULL,
  "relationship_type" varchar(64) NOT NULL,
  "excerpt" text,
  "source_section" varchar(64),
  "source_accession" varchar(32),
  "source_url" varchar(512),
  "filing_date" date,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "rel_customer_idx" ON "supplier_relationships" ("customer_cik");
CREATE INDEX IF NOT EXISTS "rel_supplier_idx" ON "supplier_relationships" ("supplier_cik");

CREATE TABLE IF NOT EXISTS "filings_processed" (
  "cik" varchar(16) NOT NULL,
  "accession_number" varchar(32) NOT NULL,
  "filing_type" varchar(16) NOT NULL,
  "processed_at" timestamp DEFAULT now() NOT NULL,
  "extraction_status" varchar(32) NOT NULL,
  "error_message" text,
  PRIMARY KEY ("cik", "accession_number")
);

CREATE TABLE IF NOT EXISTS "unresolved_suppliers" (
  "id" serial PRIMARY KEY NOT NULL,
  "name_raw" varchar(256) NOT NULL,
  "occurrence_count" integer DEFAULT 1 NOT NULL,
  "first_seen_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "unresolved_suppliers_name_raw_unique" UNIQUE("name_raw")
);
