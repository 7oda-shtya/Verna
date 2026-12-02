-- If the previous reservation build was deployed, run this before migrate deploy:
-- UPDATE "WithdrawalRequest" SET reserved=true, "reservedAmount"=amount
-- WHERE status='PENDING' AND "createdAt" >= '<deploy timestamp>';
ALTER TABLE "WithdrawalRequest"
  ADD COLUMN IF NOT EXISTS "reserved" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "reservedAmount" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "WithdrawalReservationShortfall" (
  "id" TEXT NOT NULL,
  "withdrawalRequestId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "requestedAmount" INTEGER NOT NULL,
  "availableBalance" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WithdrawalReservationShortfall_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WithdrawalReservationShortfall_withdrawalRequestId_key" UNIQUE ("withdrawalRequestId")
);

CREATE INDEX IF NOT EXISTS "WithdrawalReservationShortfall_userId_createdAt_idx"
  ON "WithdrawalReservationShortfall"("userId", "createdAt");

DO $$
DECLARE
  request_row RECORD;
  current_wallet INTEGER;
  amount_reserved INTEGER;
BEGIN
  FOR request_row IN
    SELECT "id", "userId", "amount"
    FROM "WithdrawalRequest"
    WHERE "status" = 'PENDING' AND "reserved" = false
    ORDER BY "userId", "createdAt", "id"
  LOOP
    SELECT "wallet" INTO current_wallet
    FROM "User"
    WHERE "id" = request_row."userId"
    FOR UPDATE;

    amount_reserved := LEAST(GREATEST(current_wallet, 0), request_row."amount");

    UPDATE "User"
    SET "wallet" = GREATEST("wallet" - request_row."amount", 0)
    WHERE "id" = request_row."userId";

    IF current_wallet < request_row."amount" THEN
      INSERT INTO "WithdrawalReservationShortfall" (
        "id", "withdrawalRequestId", "userId", "requestedAmount", "availableBalance"
      ) VALUES (
        request_row."id",
        request_row."id",
        request_row."userId",
        request_row."amount",
        GREATEST(current_wallet, 0)
      )
      ON CONFLICT ("withdrawalRequestId") DO NOTHING;
    END IF;

    UPDATE "WithdrawalRequest"
    SET "reserved" = true, "reservedAmount" = amount_reserved
    WHERE "id" = request_row."id" AND "reserved" = false;
  END LOOP;
END $$;
