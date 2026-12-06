ALTER TABLE "Message" ADD COLUMN "readAt" TIMESTAMP(3);

CREATE INDEX "Message_tripId_senderId_readAt_idx" ON "Message"("tripId", "senderId", "readAt");

ALTER TABLE "Notification" ADD COLUMN "data" JSONB;
