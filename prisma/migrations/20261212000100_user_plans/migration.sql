-- Plans for users: Admin and VIP (no charge, every page), Special Guest (a monthly price, chosen pages) and User (charged
-- per page). Each user gets a login ID, a phone number, the pages they may open, how they pay, and a record of payments.
-- Payments are recorded by the admin (no online payment yet). Existing users keep every page (allPages = true).

ALTER TABLE "user_profiles" DROP CONSTRAINT "user_profiles_role_check";
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_role_check" CHECK ("role" IN ('ADMIN', 'VIP', 'SPECIAL_GUEST', 'USER'));

CREATE TABLE "plan_tiers" (
  "id"         UUID NOT NULL DEFAULT gen_random_uuid(),
  "name"       TEXT NOT NULL,
  "pricePaise" INTEGER NOT NULL CHECK ("pricePaise" >= 0),
  "pages"      TEXT[] NOT NULL DEFAULT '{}',
  "sortOrder"  INTEGER NOT NULL DEFAULT 0,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt"  TIMESTAMP(3),
  CONSTRAINT "plan_tiers_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "user_profiles" ADD COLUMN "loginId" TEXT;
ALTER TABLE "user_profiles" ADD COLUMN "phone" TEXT;
ALTER TABLE "user_profiles" ADD COLUMN "allPages" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "user_profiles" ADD COLUMN "pageAccess" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "user_profiles" ADD COLUMN "planTierId" UUID;
ALTER TABLE "user_profiles" ADD COLUMN "paymentType" TEXT NOT NULL DEFAULT 'NONE';
ALTER TABLE "user_profiles" ADD COLUMN "monthlyPricePaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "user_profiles" ADD COLUMN "pagesPerMonth" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "user_profiles" ADD COLUMN "oneTimePaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_payment_type_check" CHECK ("paymentType" IN ('NONE', 'MONTHLY', 'ONE_TIME'));
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_amounts_check" CHECK ("monthlyPricePaise" >= 0 AND "pagesPerMonth" >= 0 AND "oneTimePaise" >= 0);
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_login_id_check" CHECK ("loginId" IS NULL OR "loginId" ~ '^[a-z0-9_]{3,30}$');
CREATE UNIQUE INDEX "user_profiles_loginId_key" ON "user_profiles"("loginId");
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_planTierId_fkey" FOREIGN KEY ("planTierId") REFERENCES "plan_tiers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "user_payments" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId"       UUID NOT NULL,
  "amountPaise"  INTEGER NOT NULL CHECK ("amountPaise" > 0),
  "paidOn"       DATE NOT NULL,
  "forMonth"     TEXT CHECK ("forMonth" IS NULL OR "forMonth" ~ '^\d{4}-\d{2}$'),
  "method"       TEXT,
  "note"         TEXT,
  "recordedById" UUID,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_payments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "user_payments_userId_paidOn_idx" ON "user_payments"("userId", "paidOn");
CREATE INDEX "user_payments_forMonth_idx" ON "user_payments"("forMonth");

CREATE TABLE "upgrade_requests" (
  "id"        UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId"    UUID NOT NULL,
  "tierId"    UUID NOT NULL,
  "status"    TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'APPROVED', 'DECLINED')),
  "note"      TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decidedAt" TIMESTAMP(3),
  CONSTRAINT "upgrade_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "upgrade_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "upgrade_requests_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "plan_tiers"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "upgrade_requests_status_idx" ON "upgrade_requests"("status", "createdAt");

ALTER TABLE "plan_tiers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "upgrade_requests" ENABLE ROW LEVEL SECURITY;
