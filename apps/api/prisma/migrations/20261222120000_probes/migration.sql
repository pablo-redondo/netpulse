-- DropIndex
DROP INDEX "HourlyStat_serviceId_hourBucket_key";

-- AlterTable
ALTER TABLE "CheckResult" ADD COLUMN     "probeId" TEXT NOT NULL DEFAULT 'central',
ADD COLUMN     "roundId" TEXT,
ADD COLUMN     "trusted" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "HourlyStat" ADD COLUMN     "probeId" TEXT NOT NULL DEFAULT 'central';

-- AlterTable
ALTER TABLE "Incident" ADD COLUMN     "confirmedBy" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "witnesses" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "Probe" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "tokenHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "lastRoundAt" TIMESTAMP(3),
    "blind" BOOLEAN NOT NULL DEFAULT false,
    "offlineSince" TIMESTAMP(3),

    CONSTRAINT "Probe_pkey" PRIMARY KEY ("id")
);

-- El propio servidor es la primera sonda. Tiene que existir antes de crear las
-- claves foraneas: todo el historico anterior pasa a ser suyo.
INSERT INTO "Probe" ("id", "name") VALUES ('central', 'Servidor central');

-- CreateTable
CREATE TABLE "Vote" (
    "probeId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "latencyMs" INTEGER,
    "errorMessage" TEXT,
    "measuredAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vote_pkey" PRIMARY KEY ("probeId","serviceId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Probe_name_key" ON "Probe"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Probe_tokenHash_key" ON "Probe"("tokenHash");

-- CreateIndex
CREATE INDEX "Vote_serviceId_idx" ON "Vote"("serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "CheckResult_probeId_roundId_serviceId_key" ON "CheckResult"("probeId", "roundId", "serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "HourlyStat_serviceId_probeId_hourBucket_key" ON "HourlyStat"("serviceId", "probeId", "hourBucket");

-- AddForeignKey
ALTER TABLE "Vote" ADD CONSTRAINT "Vote_probeId_fkey" FOREIGN KEY ("probeId") REFERENCES "Probe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vote" ADD CONSTRAINT "Vote_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "MonitoredService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckResult" ADD CONSTRAINT "CheckResult_probeId_fkey" FOREIGN KEY ("probeId") REFERENCES "Probe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HourlyStat" ADD CONSTRAINT "HourlyStat_probeId_fkey" FOREIGN KEY ("probeId") REFERENCES "Probe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
