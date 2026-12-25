-- Add Debt: an optional category on each debt added by hand. Existing debts have none.
ALTER TABLE "debt_entries" ADD COLUMN "categoryId" UUID;
ALTER TABLE "debt_entries" ADD CONSTRAINT "debt_entries_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "transaction_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
