-- Add Debt accepts a minus amount too (a correction or a reduction): it takes away from that person's total. Only zero is refused.
-- Existing rows are all above zero, so they already satisfy the new rule.
ALTER TABLE "debt_entries" DROP CONSTRAINT "debt_entries_amount_check";
ALTER TABLE "debt_entries" ADD CONSTRAINT "debt_entries_amount_check" CHECK ("amount" <> 0);
