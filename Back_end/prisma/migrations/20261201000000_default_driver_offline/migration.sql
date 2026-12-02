ALTER TABLE "User" ALTER COLUMN "isOnline" SET DEFAULT false;

UPDATE "User"
SET "isOnline" = false
WHERE "role" = 'DRIVER'
  AND "accountStatus" IS DISTINCT FROM 'ACTIVE';
