-- Auto Pay: what each autopay is for. A new column with a default only: existing rows and the site running before this change
-- keep working.
ALTER TABLE "autopay_entries" ADD COLUMN "reason" TEXT NOT NULL DEFAULT '';
