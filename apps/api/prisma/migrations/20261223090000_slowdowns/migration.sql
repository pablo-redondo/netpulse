-- CreateTable
CREATE TABLE "Slowdown" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "typicalMs" DOUBLE PRECISION NOT NULL,
    "peakMs" DOUBLE PRECISION NOT NULL,
    "confirmedBy" TEXT[],
    "witnesses" INTEGER NOT NULL,

    CONSTRAINT "Slowdown_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Slowdown_serviceId_endedAt_idx" ON "Slowdown"("serviceId", "endedAt");

-- CreateIndex
CREATE INDEX "Slowdown_startedAt_idx" ON "Slowdown"("startedAt" DESC);

-- AddForeignKey
ALTER TABLE "Slowdown" ADD CONSTRAINT "Slowdown_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "MonitoredService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

