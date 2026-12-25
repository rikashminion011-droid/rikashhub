-- My other expenses and My monthly bills: an optional day, so a row can name an exact date in its month. Existing rows keep only their month.
ALTER TABLE "monthly_expenses" ADD COLUMN "day" INTEGER;
ALTER TABLE "monthly_expenses" ADD CONSTRAINT "monthly_expenses_day_check" CHECK ("day" IS NULL OR "day" BETWEEN 1 AND 31);
