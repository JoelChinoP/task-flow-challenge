-- A due date becomes an instant. The days stored so far had no time: they get the end of the day.
ALTER TABLE "tasks" ADD COLUMN "due_at" TIMESTAMPTZ(3);
UPDATE "tasks" SET "due_at" = ("due_date" + TIME '23:59') AT TIME ZONE 'UTC' WHERE "due_date" IS NOT NULL;
ALTER TABLE "tasks" DROP COLUMN "due_date";

-- For the overdue filter and the order by due date.
CREATE INDEX "tasks_owner_id_due_at_id_idx" ON "tasks"("owner_id", "due_at", "id");
