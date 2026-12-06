-- My Savings, Reminders, To-Do, Daily Planner, Habits, Calories, Sleep events and check-ins, Food profiles.
-- New tables only: existing tables are not changed.
-- CreateTable
CREATE TABLE "savings_goals" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "categoryId" TEXT,
    "target" DECIMAL(14,2) NOT NULL,
    "openingAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "startDate" DATE NOT NULL,
    "targetDate" DATE,
    "accountId" UUID,
    "allocationPercent" DECIMAL(5,2) NOT NULL DEFAULT 100,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "savings_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "savings_goal_entries" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "goalId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "date" DATE NOT NULL,
    "transactionId" UUID,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "savings_goal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_reminders" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "categoryId" TEXT,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "remindMe" BOOLEAN NOT NULL DEFAULT true,
    "repeat" TEXT NOT NULL DEFAULT 'NONE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "snoozedUntil" TIMESTAMPTZ(3),
    "notifiedAt" TIMESTAMPTZ(3),
    "dismissedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "sourceType" TEXT,
    "sourceId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "user_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "todo_tasks" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "categoryId" TEXT,
    "date" DATE NOT NULL,
    "description" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "done" BOOLEAN NOT NULL DEFAULT false,
    "doneAt" TIMESTAMPTZ(3),
    "dueTime" TEXT,
    "notes" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "todo_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planner_activities" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "categoryId" TEXT,
    "date" DATE NOT NULL,
    "startTime" TEXT,
    "endTime" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "description" TEXT,
    "location" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "notes" TEXT,
    "todoTaskId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "planner_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "habits" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "categoryId" TEXT,
    "description" TEXT,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "frequency" TEXT NOT NULL DEFAULT 'DAILY',
    "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "target" INTEGER NOT NULL DEFAULT 1,
    "reminderTime" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "habits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "habit_checks" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "habitId" UUID NOT NULL,
    "periodKey" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "habit_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nutrition_foods" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "basisAmount" DECIMAL(10,2) NOT NULL,
    "basisUnit" TEXT NOT NULL,
    "servingSize" DECIMAL(10,2),
    "servingName" TEXT,
    "calories" DECIMAL(10,2) NOT NULL,
    "protein" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "carbs" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "fat" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "fibre" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "ingredients" JSONB,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "nutrition_foods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calorie_entries" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "sessionId" TEXT NOT NULL,
    "foodId" UUID,
    "name" TEXT NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL,
    "unit" TEXT NOT NULL,
    "servingSize" TEXT,
    "calories" DECIMAL(10,2) NOT NULL,
    "protein" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "carbs" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "fat" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "fibre" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "valueSource" TEXT NOT NULL DEFAULT 'MANUAL',
    "notes" TEXT,
    "foodEntryId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "calorie_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sleep_events" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "actionId" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "sleep_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sleep_checkins" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "quality" INTEGER,
    "energy" INTEGER,
    "mood" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sleep_checkins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_profiles" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "food_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_profile_entries" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "profileId" UUID NOT NULL,
    "mealId" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "amount" DECIMAL(10,2) NOT NULL,
    "covered" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "food_profile_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "savings_goals_userId_deletedAt_idx" ON "savings_goals"("userId", "deletedAt");

-- CreateIndex
CREATE INDEX "savings_goal_entries_userId_goalId_deletedAt_idx" ON "savings_goal_entries"("userId", "goalId", "deletedAt");

-- CreateIndex
CREATE INDEX "user_reminders_userId_deletedAt_status_dueAt_idx" ON "user_reminders"("userId", "deletedAt", "status", "dueAt");

-- CreateIndex
CREATE INDEX "todo_tasks_userId_deletedAt_date_idx" ON "todo_tasks"("userId", "deletedAt", "date");

-- CreateIndex
CREATE UNIQUE INDEX "planner_activities_todoTaskId_key" ON "planner_activities"("todoTaskId");

-- CreateIndex
CREATE INDEX "planner_activities_userId_deletedAt_date_idx" ON "planner_activities"("userId", "deletedAt", "date");

-- CreateIndex
CREATE INDEX "habits_userId_deletedAt_idx" ON "habits"("userId", "deletedAt");

-- CreateIndex
CREATE INDEX "habit_checks_userId_periodKey_idx" ON "habit_checks"("userId", "periodKey");

-- CreateIndex
CREATE UNIQUE INDEX "habit_checks_habitId_periodKey_key" ON "habit_checks"("habitId", "periodKey");

-- CreateIndex
CREATE INDEX "nutrition_foods_userId_deletedAt_nameKey_idx" ON "nutrition_foods"("userId", "deletedAt", "nameKey");

-- CreateIndex
CREATE INDEX "calorie_entries_userId_deletedAt_date_idx" ON "calorie_entries"("userId", "deletedAt", "date");

-- CreateIndex
CREATE INDEX "sleep_events_userId_deletedAt_at_idx" ON "sleep_events"("userId", "deletedAt", "at");

-- CreateIndex
CREATE UNIQUE INDEX "sleep_checkins_userId_date_key" ON "sleep_checkins"("userId", "date");

-- CreateIndex
CREATE INDEX "food_profiles_userId_deletedAt_idx" ON "food_profiles"("userId", "deletedAt");

-- CreateIndex
CREATE INDEX "food_profile_entries_userId_profileId_deletedAt_occurredAt_idx" ON "food_profile_entries"("userId", "profileId", "deletedAt", "occurredAt");

-- AddForeignKey
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "savings_goal_entries" ADD CONSTRAINT "savings_goal_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "savings_goal_entries" ADD CONSTRAINT "savings_goal_entries_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "savings_goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_reminders" ADD CONSTRAINT "user_reminders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "todo_tasks" ADD CONSTRAINT "todo_tasks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planner_activities" ADD CONSTRAINT "planner_activities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planner_activities" ADD CONSTRAINT "planner_activities_todoTaskId_fkey" FOREIGN KEY ("todoTaskId") REFERENCES "todo_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "habits" ADD CONSTRAINT "habits_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "habit_checks" ADD CONSTRAINT "habit_checks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "habit_checks" ADD CONSTRAINT "habit_checks_habitId_fkey" FOREIGN KEY ("habitId") REFERENCES "habits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nutrition_foods" ADD CONSTRAINT "nutrition_foods_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calorie_entries" ADD CONSTRAINT "calorie_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sleep_events" ADD CONSTRAINT "sleep_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sleep_checkins" ADD CONSTRAINT "sleep_checkins_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_profiles" ADD CONSTRAINT "food_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_profile_entries" ADD CONSTRAINT "food_profile_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_profile_entries" ADD CONSTRAINT "food_profile_entries_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "food_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;


DO $$
DECLARE
  t text;
  api_role text;
BEGIN
  FOREACH t IN ARRAY ARRAY['savings_goals','savings_goal_entries','user_reminders','todo_tasks','planner_activities','habits','habit_checks','nutrition_foods','calorie_entries','sleep_events','sleep_checkins','food_profiles','food_profile_entries'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', t, api_role);
      END IF;
    END LOOP;
  END LOOP;
END
$$;
