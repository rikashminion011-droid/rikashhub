-- Two new tables. No existing table or record is touched.
CREATE TABLE "hub_items" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "parentId" UUID,
    "refId" UUID,
    "data" JSONB NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "hub_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "hub_items_userId_kind_deletedAt_idx" ON "hub_items"("userId", "kind", "deletedAt");
CREATE INDEX "hub_items_userId_refId_idx" ON "hub_items"("userId", "refId");
ALTER TABLE "hub_items" ADD CONSTRAINT "hub_items_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "hub_files" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "hub_files_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "hub_files_userId_idx" ON "hub_files"("userId");
ALTER TABLE "hub_files" ADD CONSTRAINT "hub_files_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Like every table here: reached only through the app's server, never straight from the browser.
DO $$
DECLARE
  t text;
  api_role text;
BEGIN
  FOREACH t IN ARRAY ARRAY['hub_items','hub_files'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', t, api_role);
      END IF;
    END LOOP;
  END LOOP;
END
$$;
