-- The statement (uploaded file) a credit card statement line belongs to, as the month its cycle starts in: '2026-11' is the
-- statement of 15 Nov to 15 Dec. Nullable, so rows saved by an older version of the app still work (they go by their date).
ALTER TABLE "credit_statement_entries" ADD COLUMN "statementMonth" VARCHAR(7);

-- Lines already imported: the lines of one upload were saved together (a millisecond apart), so they are put back together by the
-- time they were saved, and every line of an upload gets the statement month most of its lines fall in (16th to 15th, India time).
WITH marked AS (
  SELECT "id", "userId", "portalId", "createdAt",
         to_char(("occurredAt" AT TIME ZONE 'UTC') + INTERVAL '5 hours 30 minutes' - INTERVAL '15 days', 'YYYY-MM') AS month,
         CASE WHEN "createdAt" - lag("createdAt") OVER (PARTITION BY "userId", "portalId" ORDER BY "createdAt", "id") <= INTERVAL '2 seconds' THEN 0 ELSE 1 END AS starts
  FROM "credit_statement_entries"
), uploads AS (
  SELECT "id", "userId", "portalId", month,
         sum(starts) OVER (PARTITION BY "userId", "portalId" ORDER BY "createdAt", "id" ROWS UNBOUNDED PRECEDING) AS upload
  FROM marked
), chosen AS (
  SELECT DISTINCT ON ("userId", "portalId", upload) "userId", "portalId", upload, month
  FROM (SELECT "userId", "portalId", upload, month, count(*) AS lines FROM uploads GROUP BY 1, 2, 3, 4) counted
  ORDER BY "userId", "portalId", upload, lines DESC, month
)
UPDATE "credit_statement_entries" e
SET "statementMonth" = c.month
FROM uploads u JOIN chosen c ON c."userId" = u."userId" AND c."portalId" = u."portalId" AND c.upload = u.upload
WHERE e."id" = u."id";

CREATE INDEX "credit_statement_entries_userId_portalId_statementMonth_idx" ON "credit_statement_entries"("userId", "portalId", "statementMonth");
