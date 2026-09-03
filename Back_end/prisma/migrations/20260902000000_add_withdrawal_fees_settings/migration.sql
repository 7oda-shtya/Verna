CREATE TYPE "WithdrawalMethod" AS ENUM ('VODAFONE_CASH', 'ETISALAT_CASH', 'INSTAPAY', 'BANK_ACCOUNT');

ALTER TABLE "WithdrawalRequest"
  ADD COLUMN "method" "WithdrawalMethod" NOT NULL DEFAULT 'VODAFONE_CASH',
  ADD COLUMN "destinationDetails" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "feeAmount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "netAmount" INTEGER NOT NULL DEFAULT 0;

UPDATE "WithdrawalRequest"
SET "destinationDetails" = "proof", "netAmount" = "amount";

ALTER TABLE "WithdrawalRequest"
  DROP COLUMN "proof",
  ALTER COLUMN "method" DROP DEFAULT,
  ALTER COLUMN "destinationDetails" DROP DEFAULT,
  ALTER COLUMN "feeAmount" DROP DEFAULT,
  ALTER COLUMN "netAmount" DROP DEFAULT;

CREATE TABLE "WithdrawalFeeConfig" (
  "method" "WithdrawalMethod" NOT NULL,
  "feePercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "feeFixed" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "WithdrawalFeeConfig_pkey" PRIMARY KEY ("method")
);

INSERT INTO "WithdrawalFeeConfig" ("method", "feePercent", "feeFixed") VALUES
  ('VODAFONE_CASH', 0, 0),
  ('ETISALAT_CASH', 0, 0),
  ('INSTAPAY', 0, 0),
  ('BANK_ACCOUNT', 0, 0);

CREATE TABLE "AppSettings" (
  "id" TEXT NOT NULL,
  "walletRechargeEnabled" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "AppSettings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "AppSettings" ("id", "walletRechargeEnabled") VALUES ('singleton', true);
