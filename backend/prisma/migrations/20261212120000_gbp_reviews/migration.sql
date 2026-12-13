-- Google Business Profile reviews
CREATE TABLE "gbp_connection" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "refresh_token" TEXT NOT NULL,
    "scope" TEXT,
    "connected_by" INTEGER,
    "connected_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "gbp_connection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "gbp_location" (
    "location_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "city" TEXT,
    "property_code" TEXT,
    "average_rating" DECIMAL(3,2),
    "review_count" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "synced_at" TIMESTAMPTZ(3),
    CONSTRAINT "gbp_location_pkey" PRIMARY KEY ("location_id")
);

CREATE TABLE "gbp_review" (
    "review_id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "star_rating" INTEGER NOT NULL,
    "comment" TEXT,
    "create_time" TIMESTAMPTZ(3) NOT NULL,
    "update_time" TIMESTAMPTZ(3) NOT NULL,
    "reply_comment" TEXT,
    "reply_time" TIMESTAMPTZ(3),
    "synced_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "gbp_review_pkey" PRIMARY KEY ("review_id"),
    CONSTRAINT "gbp_review_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "gbp_location"("location_id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "gbp_review_location_id_create_time_idx" ON "gbp_review"("location_id", "create_time");
CREATE INDEX "gbp_review_create_time_idx" ON "gbp_review"("create_time");

UPDATE "source_system" SET "name" = 'Google Business Profile (reviews)', "access_type" = 'api', "updated_at" = now() WHERE "code" = 'gbp';
