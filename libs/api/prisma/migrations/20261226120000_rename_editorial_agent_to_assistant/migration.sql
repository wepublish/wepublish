-- The feature is called «Redigier-Assistent». Its name and the prompt written on
-- first use still say «Redigier-Agent»; everything else in them stays as it is.
UPDATE "ai.editorial_agents"
SET "name" = replace("name", 'Redigier-Agent', 'Redigier-Assistent'),
    "prompt" = replace("prompt", 'Redigier-Agent', 'Redigier-Assistent')
WHERE "name" LIKE '%Redigier-Agent%' OR "prompt" LIKE '%Redigier-Agent%';
