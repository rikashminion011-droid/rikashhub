-- Challenges (Habits renamed): a challenge holds tasks (the habits). Existing habits keep every tick and are shown under
-- "My habits" until moved into a challenge: nothing is changed or removed, only new columns and tables are added.
-- Also My Personal Diary (diaries, pages) and Quick Notes (titles, notes).

CREATE TABLE "challenges" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "days" INTEGER NOT NULL CHECK ("days" BETWEEN 1 AND 1000),
    "startDate" DATE NOT NULL,
    "excludedWeekdays" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
    "view" TEXT NOT NULL DEFAULT 'WEEKLY',
    "trackType" TEXT NOT NULL DEFAULT 'CHECK',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "challenges_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "challenges_userId_deletedAt_idx" ON "challenges"("userId", "deletedAt");
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "habits" ADD COLUMN "challengeId" UUID;
CREATE INDEX "habits_challengeId_idx" ON "habits"("challengeId");
ALTER TABLE "habits" ADD CONSTRAINT "habits_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "challenges"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "habit_checks" ADD COLUMN "note" TEXT;

CREATE TABLE "diaries" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#7c3aed',
    "passwordHash" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "diaries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "diaries_userId_deletedAt_idx" ON "diaries"("userId", "deletedAt");
ALTER TABLE "diaries" ADD CONSTRAINT "diaries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "diary_pages" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "diaryId" UUID NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "content" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "diary_pages_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "diary_pages_diaryId_pageNumber_key" ON "diary_pages"("diaryId", "pageNumber");
CREATE INDEX "diary_pages_userId_diaryId_deletedAt_idx" ON "diary_pages"("userId", "diaryId", "deletedAt");
ALTER TABLE "diary_pages" ADD CONSTRAINT "diary_pages_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "diary_pages" ADD CONSTRAINT "diary_pages_diaryId_fkey" FOREIGN KEY ("diaryId") REFERENCES "diaries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "note_groups" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#7c3aed',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "note_groups_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "note_groups_userId_deletedAt_idx" ON "note_groups"("userId", "deletedAt");
ALTER TABLE "note_groups" ADD CONSTRAINT "note_groups_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "quick_notes" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "quick_notes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "quick_notes_userId_groupId_deletedAt_idx" ON "quick_notes"("userId", "groupId", "deletedAt");
ALTER TABLE "quick_notes" ADD CONSTRAINT "quick_notes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quick_notes" ADD CONSTRAINT "quick_notes_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "note_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Like every table here: reached only through the app's server, never straight from the browser.
DO $$
DECLARE
  t text;
  api_role text;
BEGIN
  FOREACH t IN ARRAY ARRAY['challenges','diaries','diary_pages','note_groups','quick_notes'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', t, api_role);
      END IF;
    END LOOP;
  END LOOP;
END
$$;
