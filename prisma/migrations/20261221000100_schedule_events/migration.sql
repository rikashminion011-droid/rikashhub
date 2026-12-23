-- My Schedule: appointments, plans and anything else with a date, with repeats and the days left out. Only a new table is added.

CREATE TABLE "schedule_events" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'APPOINTMENT',
    "importance" TEXT NOT NULL DEFAULT 'STANDARD',
    "date" DATE NOT NULL,
    "startTime" VARCHAR(5),
    "endTime" VARCHAR(5),
    "notes" TEXT,
    "repeat" TEXT NOT NULL DEFAULT 'NONE',
    "repeatWeekdays" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
    "repeatUntil" DATE,
    "exceptWeekdays" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
    "exceptDates" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "remindMinutes" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "schedule_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "schedule_events_userId_deletedAt_date_idx" ON "schedule_events"("userId", "deletedAt", "date");
ALTER TABLE "schedule_events" ADD CONSTRAINT "schedule_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Like every table here: reached only through the app's server, never straight from the browser.
DO $$
DECLARE
  api_role text;
BEGIN
  ALTER TABLE "schedule_events" ENABLE ROW LEVEL SECURITY;
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE "schedule_events" FROM %I', api_role);
    END IF;
  END LOOP;
END
$$;
