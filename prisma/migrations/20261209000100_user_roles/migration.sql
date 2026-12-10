-- Who may manage the app (ADMIN), a label for special users (VIP), and everyone else (USER); and whether the account may
-- be used (ACTIVE) or is blocked by an admin (SUSPENDED). New columns with defaults only: existing rows and the site running
-- before this change keep working.
ALTER TABLE "user_profiles" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'USER';
ALTER TABLE "user_profiles" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "user_profiles" ADD COLUMN "statusChangedAt" TIMESTAMP(3);
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_role_check" CHECK ("role" IN ('ADMIN', 'VIP', 'USER'));
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_status_check" CHECK ("status" IN ('ACTIVE', 'SUSPENDED'));

-- The first person to use the app (its owner) becomes the admin.
UPDATE "user_profiles" SET "role" = 'ADMIN'
WHERE "userId" = (SELECT "id" FROM "users" WHERE "deletedAt" IS NULL ORDER BY "createdAt" ASC LIMIT 1);
