-- Semnox / Tixera bill-level sales (downloaded from the web-reports portal)
CREATE TABLE "semnox_sale" (
    "property_code" TEXT NOT NULL,
    "trx_id" TEXT NOT NULL,
    "major_group" TEXT NOT NULL,
    "trx_at" TIMESTAMPTZ(3) NOT NULL,
    "business_date" DATE NOT NULL,
    "pos" TEXT,
    "gross" DECIMAL(14,2) NOT NULL,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "net" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "semnox_sale_pkey" PRIMARY KEY ("property_code","trx_id","major_group")
);
CREATE INDEX "semnox_sale_business_date_idx" ON "semnox_sale"("business_date");

UPDATE "source_system" SET "name" = 'Semnox / Tixera (tickets & rides)', "access_type" = 'web_report', "notes" = 'Hourly CSV download from Tixera web reports', "updated_at" = now() WHERE "code" = 'semnox';
