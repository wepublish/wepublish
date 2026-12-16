-- The tracking defaults of a send over SMTP (D10); a campaign can override them.
INSERT INTO "settings" ("id", "modifiedAt", "name", "value", "settingRestriction") VALUES (gen_random_uuid(), CURRENT_TIMESTAMP, 'newsletterTrackOpens', 'true'::jsonb, '{"allowedValues": {"boolChoice": true}}'::jsonb) ON CONFLICT ("name") DO NOTHING;
INSERT INTO "settings" ("id", "modifiedAt", "name", "value", "settingRestriction") VALUES (gen_random_uuid(), CURRENT_TIMESTAMP, 'newsletterTrackClicks', 'true'::jsonb, '{"allowedValues": {"boolChoice": true}}'::jsonb) ON CONFLICT ("name") DO NOTHING;
