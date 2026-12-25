-- Break page (time played, best scores), scroll time, check-ins, focus rounds and savings rewards. Only new tables are added.

CREATE TABLE "scroll_days" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "minutes" INTEGER NOT NULL CHECK ("minutes" BETWEEN 0 AND 1440),
    "limitMinutes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "scroll_days_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "scroll_days_userId_date_key" ON "scroll_days"("userId", "date");
ALTER TABLE "scroll_days" ADD CONSTRAINT "scroll_days_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "scroll_checkins" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "answer" TEXT NOT NULL,
    "swap" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "scroll_checkins_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "scroll_checkins_userId_date_idx" ON "scroll_checkins"("userId", "date");
ALTER TABLE "scroll_checkins" ADD CONSTRAINT "scroll_checkins_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "scroll_rewards" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "kind" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "entryId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "scroll_rewards_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "scroll_rewards_userId_date_kind_key" ON "scroll_rewards"("userId", "date", "kind");
ALTER TABLE "scroll_rewards" ADD CONSTRAINT "scroll_rewards_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "focus_sessions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "minutes" INTEGER NOT NULL CHECK ("minutes" BETWEEN 1 AND 180),
    "endedAt" TIMESTAMPTZ(3) NOT NULL,
    "title" TEXT,
    "sourceType" TEXT,
    "sourceId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "focus_sessions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "focus_sessions_userId_date_idx" ON "focus_sessions"("userId", "date");
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "break_days" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "break_days_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "break_days_userId_date_key" ON "break_days"("userId", "date");
ALTER TABLE "break_days" ADD CONSTRAINT "break_days_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "break_scores" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "game" TEXT NOT NULL,
    "best" INTEGER,
    "plays" INTEGER NOT NULL DEFAULT 0,
    "state" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "break_scores_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "break_scores_userId_game_key" ON "break_scores"("userId", "game");
ALTER TABLE "break_scores" ADD CONSTRAINT "break_scores_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Like every table here: reached only through the app's server, never straight from the browser.
DO $$
DECLARE
  t text;
  api_role text;
BEGIN
  FOREACH t IN ARRAY ARRAY['scroll_days','scroll_checkins','scroll_rewards','focus_sessions','break_days','break_scores'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', t, api_role);
      END IF;
    END LOOP;
  END LOOP;
END
$$;
