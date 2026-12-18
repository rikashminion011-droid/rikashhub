-- Amounts typed by hand for each recipient of a Credit Portal line, in paise by their id ({"<id>": 50000}). Nullable: null (every
-- row today) means the amount is shared evenly, as before, so an older version of the app keeps working.
ALTER TABLE "credit_statement_entries" ADD COLUMN "customShares" JSONB;
ALTER TABLE "credit_portal_entries" ADD COLUMN "customShares" JSONB;
