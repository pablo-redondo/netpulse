-- Render bloquea la salida a los puertos 25, 465 y 587 en el plan gratuito, asi
-- que "Gmail SMTP TCP:587" salia caido siempre sin estarlo. Se retira, no se
-- borra: su historico sigue en la base de datos. Lo sustituye el IMAP de Gmail.
UPDATE "Incident" SET "resolvedAt" = NOW()
WHERE "resolvedAt" IS NULL
  AND "serviceId" IN (SELECT "id" FROM "MonitoredService" WHERE "name" = 'Gmail SMTP TCP:587');

INSERT INTO "MonitoredService" ("id", "name", "type", "target", "vlanGroup")
SELECT gen_random_uuid()::text, 'Gmail IMAP TCP:993', 'TCP', 'imap.gmail.com:993', "vlanGroup"
FROM "MonitoredService"
WHERE "name" = 'Gmail SMTP TCP:587'
ON CONFLICT ("name") DO NOTHING;

UPDATE "MonitoredService" SET "isActive" = false WHERE "name" = 'Gmail SMTP TCP:587';
