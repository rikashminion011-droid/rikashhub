-- Grocery Notes: one row for each item on a month's list.

CREATE TABLE "grocery_items" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "quantityMilli" INTEGER,
    "unitId" TEXT,
    "unitOther" TEXT,
    "ratePaise" INTEGER,
    "totalPaise" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "place" TEXT,
    "statusId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "grocery_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "grocery_items_month_check" CHECK ("month" ~ '^\d{4}-(0[1-9]|1[0-2])$'),
    CONSTRAINT "grocery_items_amounts_check" CHECK ("totalPaise" >= 0 AND ("ratePaise" IS NULL OR "ratePaise" >= 0) AND ("quantityMilli" IS NULL OR "quantityMilli" > 0))
);

CREATE INDEX "grocery_items_userId_deletedAt_month_idx" ON "grocery_items"("userId", "deletedAt", "month");

ALTER TABLE "grocery_items" ADD CONSTRAINT "grocery_items_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "grocery_items" ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', 'grocery_items', api_role);
    END IF;
  END LOOP;
END
$$;
