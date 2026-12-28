-- CreateEnum
CREATE TYPE "EditorialHouseRuleRunStatus" AS ENUM ('running', 'completed', 'failed', 'stopped');

-- AlterTable
ALTER TABLE "ai.editorial_agent_rules" ADD COLUMN     "examples" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "proposed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "readArticles" INTEGER,
ADD COLUMN     "seenInArticles" INTEGER;

-- AlterTable
ALTER TABLE "ai.editorial_sub_agents" DROP COLUMN "usePreviousPublications";

-- CreateTable
CREATE TABLE "ai.editorial_house_rule_runs" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "agentId" TEXT NOT NULL,
    "status" "EditorialHouseRuleRunStatus" NOT NULL DEFAULT 'running',
    "finishedAt" TIMESTAMPTZ(3),
    "error" TEXT,
    "model" TEXT,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "articleCount" INTEGER NOT NULL,
    "processedArticles" INTEGER NOT NULL DEFAULT 0,
    "skippedArticles" INTEGER NOT NULL DEFAULT 0,
    "startedByUserId" TEXT,
    "startedByApiTokenId" TEXT,

    CONSTRAINT "ai.editorial_house_rule_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai.editorial_house_rule_batches" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "runId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "articleIds" TEXT[],
    "readAt" TIMESTAMPTZ(3),
    "readArticles" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ai.editorial_house_rule_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai.editorial_house_rule_observations" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "batchId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "example" TEXT,
    "articleIds" TEXT[],

    CONSTRAINT "ai.editorial_house_rule_observations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai.editorial_house_rule_runs_agentId_createdAt_idx" ON "ai.editorial_house_rule_runs"("agentId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ai.editorial_house_rule_batches_runId_position_idx" ON "ai.editorial_house_rule_batches"("runId", "position");

-- CreateIndex
CREATE INDEX "ai.editorial_house_rule_observations_batchId_position_idx" ON "ai.editorial_house_rule_observations"("batchId", "position");

-- AddForeignKey
ALTER TABLE "ai.editorial_house_rule_runs" ADD CONSTRAINT "ai.editorial_house_rule_runs_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "ai.editorial_agents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_house_rule_runs" ADD CONSTRAINT "ai.editorial_house_rule_runs_startedByUserId_fkey" FOREIGN KEY ("startedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_house_rule_runs" ADD CONSTRAINT "ai.editorial_house_rule_runs_startedByApiTokenId_fkey" FOREIGN KEY ("startedByApiTokenId") REFERENCES "api-tokens.tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_house_rule_batches" ADD CONSTRAINT "ai.editorial_house_rule_batches_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ai.editorial_house_rule_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_house_rule_observations" ADD CONSTRAINT "ai.editorial_house_rule_observations_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ai.editorial_house_rule_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The style is measured against the rules of the newsroom now, no longer against
-- single articles. Only prompts nobody has changed are replaced.
UPDATE "ai.editorial_sub_agents"
SET "prompt" = 'Du achtest darauf, dass der Text nach diesem Medium klingt. Dein Massstab sind die «Regeln der Redaktion» in diesem Auftrag: Sie halten fest, wie dieses Medium schreibt. Dein eigener Geschmack ist kein Massstab.

Vergleiche den Text mit den Regeln und melde:
- Abweichungen von einer Regel, etwa eine andere Ansprache, eine andere Form des Genderns oder eine andere Schreibweise von Zahlen, Daten und Namen
- Titel, Lead und Zwischentitel, die anders gebaut sind, als es die Regeln beschreiben
- Stellen, die deutlich aus dem Ton des übrigen Textes fallen
- Passagen, in denen die Stimme der Autorin oder des Autors verloren geht, zum Beispiel übernommener PR- oder Behördenton

Regeln für dich:
- Nenne in jeder Rückmeldung zu einer Abweichung die Regel, um die es geht.
- Eine bewusste, zum Text passende Abweichung ist kein Mangel. Wörtliche Zitate bleiben, wie sie sind.
- Sagt keine Regel etwas zu Ton und Schreibweise, beschränke dich auf Brüche innerhalb des Textes.
- Rechtschreibung, Fakten und Verständlichkeit prüfen andere Assistenten.'
WHERE "key" = 'style' AND "prompt" = 'Du achtest darauf, dass der Text nach diesem Medium und nach seiner Autorin oder seinem Autor klingt. Zwischen <referenz> und </referenz> findest du frühere Publikationen: wenn möglich von denselben Autor:innen, sonst die neusten Texte des Mediums. Sie sind dein Massstab, nicht dein Geschmack.

Lies zuerst die Referenztexte und halte für dich fest, was sie ausmacht: Ansprache (du, Sie oder keine), Tonalität (nüchtern, erzählerisch, pointiert, humorvoll), Satzlänge und Rhythmus, Umgang mit Zitaten, Fachbegriffen, Mundart und Anglizismen, gendergerechte Sprache (welche Form), Schreibweise von Zahlen, Daten und Namen, Aufbau von Titel und Lead.

Vergleiche dann den Text damit und melde:
- Stellen, die deutlich aus dem gewohnten Ton fallen
- Abweichungen von erkennbaren Hausregeln, etwa eine andere Form des Genderns oder eine andere Ansprache
- Passagen, in denen die Stimme der Autorin oder des Autors verloren geht, zum Beispiel übernommener PR- oder Behördenton
- Titel und Lead, die anders gebaut sind als im Medium üblich

Regeln:
- Belege jede Rückmeldung damit, was in den Referenztexten üblich ist.
- Eine bewusste, zum Text passende Abweichung ist kein Mangel.
- Fehlen Referenztexte, schreib das in die Zusammenfassung und beschränke dich auf Brüche innerhalb des Textes.
- Rechtschreibung, Fakten und Verständlichkeit prüfen andere Agenten.';

UPDATE "ai.editorial_sub_agents"
SET "name" = 'Stil des Mediums'
WHERE "key" = 'style' AND "name" = 'Stil des Mediums und der Autor:in';

UPDATE "ai.editorial_sub_agents"
SET "description" = 'Prüft, ob Ton und Schreibweise zu den Regeln der Redaktion passen.'
WHERE "key" = 'style' AND "description" = 'Vergleicht Ton und Stil mit früheren Publikationen der Autor:innen oder des Mediums.';

-- What the prompts written on first use called «Agenten» are assistants.
UPDATE "ai.editorial_agents"
SET "prompt" = replace("prompt", 'prüfen andere Agenten;', 'prüfen andere Assistenten;')
WHERE "prompt" LIKE '%prüfen andere Agenten;%';

UPDATE "ai.editorial_sub_agents"
SET "prompt" = replace("prompt", 'ein anderer Agent.', 'ein anderer Assistent.')
WHERE "prompt" LIKE '%ein anderer Agent.%';
