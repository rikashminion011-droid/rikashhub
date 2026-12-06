-- What was typed beside an "Others" choice ("Local Vegetable Shop"), shown as "Others – Local Vegetable Shop".
-- Optional columns only: rows already saved, and the site running before this change, are not affected.
ALTER TABLE "shopping_purchases" ADD COLUMN "platformDetail" TEXT;
ALTER TABLE "shopping_cart_items" ADD COLUMN "categoryDetail" TEXT;
ALTER TABLE "credit_statement_entries" ADD COLUMN "categoryDetail" TEXT;
