-- bexio contacts of readers abroad carry the integration's configured country
-- instead of the reader's. The nightly contact sync pushes only readers whose
-- data changed since their last push, so these readers are marked as never
-- pushed: the next run sends them again, with their country.
UPDATE "users.payment-providers" AS link
SET "syncedAt" = NULL
FROM "settings.paymentprovider" AS provider, "users.addresses" AS address
WHERE provider."id" = link."paymentProviderID"
  AND provider."type" = 'bexio'
  AND address."userId" = link."userId"
  AND link."syncedAt" IS NOT NULL
  AND btrim(coalesce(address."country", '')) <> ''
  AND lower(btrim(address."country")) NOT IN (
    'ch', 'schweiz', 'suisse', 'svizzera', 'svizra', 'switzerland'
  );
