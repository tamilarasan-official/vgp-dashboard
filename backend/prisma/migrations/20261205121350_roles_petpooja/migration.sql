-- CreateTable
CREATE TABLE "app_role" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "permissions" TEXT[],
    "system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "app_role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pp_outlet" (
    "rest_id" TEXT NOT NULL,
    "petpooja_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "property_code" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pp_outlet_pkey" PRIMARY KEY ("rest_id")
);

-- CreateTable
CREATE TABLE "pp_order" (
    "id" BIGSERIAL NOT NULL,
    "rest_id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "ref_id" TEXT,
    "order_date" DATE NOT NULL,
    "created_on" TIMESTAMPTZ(3) NOT NULL,
    "order_type" TEXT,
    "sub_order_type" TEXT,
    "order_from" TEXT,
    "payment_type" TEXT,
    "custom_payment_type" TEXT,
    "status" TEXT NOT NULL,
    "table_no" TEXT,
    "persons" INTEGER NOT NULL DEFAULT 0,
    "core_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "service_charge" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "delivery_charges" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "container_charges" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "round_off" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tip" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "waived_off" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "biller_name" TEXT,
    "online_order_id" TEXT,
    "cancel_reason" TEXT,
    "comp_reason" TEXT,
    "taxes" JSONB,
    "discounts" JSONB,
    "synced_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pp_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pp_order_item" (
    "id" BIGSERIAL NOT NULL,
    "order_pk" BIGINT NOT NULL,
    "item_id" TEXT,
    "item_code" TEXT,
    "name" TEXT NOT NULL,
    "category_id" TEXT,
    "category_name" TEXT,
    "price" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "quantity" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "addons" JSONB,

    CONSTRAINT "pp_order_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pp_order_payment" (
    "id" BIGSERIAL NOT NULL,
    "order_pk" BIGINT NOT NULL,
    "mode" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "pp_order_payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "app_role_code_key" ON "app_role"("code");

-- CreateIndex
CREATE INDEX "pp_order_order_date_idx" ON "pp_order"("order_date");

-- CreateIndex
CREATE UNIQUE INDEX "pp_order_rest_id_order_id_key" ON "pp_order"("rest_id", "order_id");

-- CreateIndex
CREATE INDEX "pp_order_item_order_pk_idx" ON "pp_order_item"("order_pk");

-- CreateIndex
CREATE INDEX "pp_order_payment_order_pk_idx" ON "pp_order_payment"("order_pk");

-- Seed roles (the owner manages these from the dashboard afterwards)
INSERT INTO "app_role" ("code","name","description","permissions","system","updated_at") VALUES
 ('owner','Owner','Full access. Creates roles and users.', ARRAY['overview','velocity','fnb','retail','tickets','crm','reviews','hr','tally.view','tally.upload','feedback.view','feedback.upload','settings','users'], true, now()),
 ('admin','Administrator','Full access including users and roles.', ARRAY['overview','velocity','fnb','retail','tickets','crm','reviews','hr','tally.view','tally.upload','feedback.view','feedback.upload','settings','users'], false, now()),
 ('viewer','Management','Read-only view of every dashboard page.', ARRAY['overview','velocity','fnb','retail','tickets','crm','reviews','hr','tally.view','feedback.view'], false, now()),
 ('tally_uploader','Accounts team','Uploads Tally reports.', ARRAY['tally.view','tally.upload'], false, now()),
 ('feedback_uploader','Feedback team','Uploads Thought Metrics reports.', ARRAY['feedback.view','feedback.upload'], false, now())
ON CONFLICT ("code") DO NOTHING;

-- Any role code already used by a user must exist before the foreign key is added
INSERT INTO "app_role" ("code","name","permissions","updated_at")
SELECT DISTINCT u."role", u."role", ARRAY[]::text[], now() FROM "app_user" u
ON CONFLICT ("code") DO NOTHING;

-- The first administrator becomes the owner
UPDATE "app_user" SET "role" = 'owner' WHERE "id" = (SELECT min("id") FROM "app_user" WHERE "role" = 'admin');

-- Petpooja F&B is live; Retail is tracked as its own source
UPDATE "source_system" SET "name" = 'Petpooja F&B (restaurant POS)', "status" = 'live', "updated_at" = now() WHERE "code" = 'petpooja';
INSERT INTO "source_system" ("code","name","access_type","status","updated_at")
VALUES ('petpooja_retail','Petpooja Retail (gift shop POS)','api','pending', now())
ON CONFLICT ("code") DO NOTHING;

-- AddForeignKey
ALTER TABLE "app_user" ADD CONSTRAINT "app_user_role_fkey" FOREIGN KEY ("role") REFERENCES "app_role"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pp_order" ADD CONSTRAINT "pp_order_rest_id_fkey" FOREIGN KEY ("rest_id") REFERENCES "pp_outlet"("rest_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pp_order_item" ADD CONSTRAINT "pp_order_item_order_pk_fkey" FOREIGN KEY ("order_pk") REFERENCES "pp_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pp_order_payment" ADD CONSTRAINT "pp_order_payment_order_pk_fkey" FOREIGN KEY ("order_pk") REFERENCES "pp_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
