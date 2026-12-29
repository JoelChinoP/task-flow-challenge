-- PostgreSQL generates the ids (native since version 18). Existing ids stay as they are.
ALTER TABLE "users" ALTER COLUMN "id" SET DEFAULT uuidv7();
ALTER TABLE "tasks" ALTER COLUMN "id" SET DEFAULT uuidv7();
