-- The category typed as "DEPT" was meant to be "DEBT". Only its name changes: transactions point at the category by id, so they
-- keep it and show the new name. Upper and lower case are kept (DEPT -> DEBT, Dept -> Debt).
-- Only the owner's (admin's) categories are touched, and one is left alone when a category with the new name is already beside it.
UPDATE "transaction_categories" c
SET "name" = replace(replace(replace(c."name", 'DEPT', 'DEBT'), 'Dept', 'Debt'), 'dept', 'debt'),
    "updatedAt" = CURRENT_TIMESTAMP
WHERE c."name" ~ '\m(DEPT|Dept|dept)\M'
  AND EXISTS (SELECT 1 FROM "user_profiles" p WHERE p."userId" = c."userId" AND p."role" = 'ADMIN')
  AND NOT EXISTS (
    SELECT 1 FROM "transaction_categories" o
    WHERE o."userId" = c."userId"
      AND o."type" = c."type"
      AND o."parentId" IS NOT DISTINCT FROM c."parentId"
      AND o."id" <> c."id"
      AND lower(o."name") = replace(lower(c."name"), 'dept', 'debt')
  );
