CREATE TABLE "AiDraftLog" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "userText" TEXT NOT NULL,
    "rawResponse" JSONB NOT NULL,
    "validatedOk" BOOLEAN NOT NULL DEFAULT false,
    "tokensUsed" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiDraftLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AiDraftLog_organisationId_createdAt_idx" ON "AiDraftLog"("organisationId", "createdAt");

ALTER TABLE "AiDraftLog" ADD CONSTRAINT "AiDraftLog_organisationId_fkey"
    FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AiDraftLog" ADD CONSTRAINT "AiDraftLog_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
