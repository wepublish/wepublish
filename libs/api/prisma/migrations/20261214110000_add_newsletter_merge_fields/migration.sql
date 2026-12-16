-- CreateTable
CREATE TABLE "newsletter_merge_fields" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "tag" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "expression" TEXT NOT NULL,
    "fallback" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL,

    CONSTRAINT "newsletter_merge_fields_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_merge_fields_tag_key" ON "newsletter_merge_fields"("tag");

-- Fill the definitions once from the medium's Mailchimp sync configuration.
-- The definitions belong to the medium, so a second configuration would make
-- one of them change what its audience receives without anyone noticing:
-- merge them by hand before this runs.
DO $$
DECLARE
  provider_count integer;
  provider_names text;
  duplicate_tags text;
BEGIN
  SELECT count(*), string_agg(id || ' (' || coalesce(name, '') || ')', ', ' ORDER BY id)
    INTO provider_count, provider_names
    FROM "settings.syncprovider";

  IF provider_count > 1 THEN
    RAISE EXCEPTION 'newsletter_merge_fields: expected at most one sync configuration, found % rows in settings.syncprovider: %. Merge them into one first.',
      provider_count, provider_names;
  END IF;

  SELECT string_agg(tag, ', ' ORDER BY tag)
    INTO duplicate_tags
    FROM (
      SELECT mapping->>'tag' AS tag
        FROM "settings.syncprovider" provider,
             jsonb_array_elements(provider."mailchimp_mergeFieldMappings") mapping
       GROUP BY mapping->>'tag'
      HAVING count(*) > 1
    ) duplicates;

  IF duplicate_tags IS NOT NULL THEN
    RAISE EXCEPTION 'newsletter_merge_fields: the sync configuration''s mappings share a tag: %. Remove the duplicates first.',
      duplicate_tags;
  END IF;

  INSERT INTO "newsletter_merge_fields" ("modifiedAt", "tag", "label", "expression", "fallback", "position")
  SELECT CURRENT_TIMESTAMP,
         mapping.value->>'tag',
         mapping.value->>'tag',
         mapping.value->>'expression',
         '',
         (mapping.ordinality - 1)::integer
    FROM "settings.syncprovider" provider,
         jsonb_array_elements(provider."mailchimp_mergeFieldMappings") WITH ORDINALITY mapping(value, ordinality);
END $$;
