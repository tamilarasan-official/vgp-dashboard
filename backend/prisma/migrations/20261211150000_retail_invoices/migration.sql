-- Petpooja Retail invoices (Sales Register, invoice level)
CREATE TABLE "retail_invoice" (
    "invoice_id" BIGINT NOT NULL,
    "org_id" BIGINT NOT NULL,
    "shop" TEXT NOT NULL,
    "property_code" TEXT NOT NULL DEFAULT 'WW',
    "business_date" DATE NOT NULL,
    "voucher_no" TEXT,
    "taxable" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "payment_mode" TEXT,
    "status" TEXT,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "retail_invoice_pkey" PRIMARY KEY ("invoice_id")
);
CREATE INDEX "retail_invoice_business_date_idx" ON "retail_invoice"("business_date");
CREATE INDEX "retail_invoice_org_id_business_date_idx" ON "retail_invoice"("org_id", "business_date");

UPDATE "source_system" SET "name" = 'Petpooja Retail (Souvenir, Dress, Carnival Games)', "access_type" = 'web_report', "notes" = 'Hourly from Petpooja Invoice Sales Register', "updated_at" = now() WHERE "code" = 'petpooja_retail';
