ALTER TABLE "users" ADD COLUMN "updated_at" TIMESTAMPTZ(3);
UPDATE "users" SET "updated_at" = "created_at";
ALTER TABLE "users" ALTER COLUMN "updated_at" SET NOT NULL;

-- Deleted tasks are kept and hidden. Those deleted before this migration are already gone.
ALTER TABLE "tasks" ADD COLUMN "deleted_at" TIMESTAMPTZ(3);
