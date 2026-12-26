import { AiChatRequest } from '../chat/ai-chat.model';
import {
  SUB_AGENT_ANSWER_INSTRUCTIONS,
  SUB_AGENT_ANSWER_SCHEMA,
} from './findings';

export type ReferencePublication = {
  title: string | null;
  publishedAt: Date | null;
  text: string;
};

export const MAX_REFERENCE_LENGTH = 6000;

const dateFormat = new Intl.DateTimeFormat('de-CH', {
  timeZone: 'Europe/Zurich',
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
});

const shorten = (text: string) =>
  text.length > MAX_REFERENCE_LENGTH ?
    `${text.slice(0, MAX_REFERENCE_LENGTH)} […]`
  : text;

export function renderReference(
  publications: ReferencePublication[],
  bySameAuthors: boolean
): string | null {
  if (!publications.length) {
    return null;
  }

  const origin = bySameAuthors ? 'derselben Autor:innen' : 'des Mediums';

  return [
    `Frühere Publikationen ${origin}, nur zum Vergleich von Stil und Tonalität:`,
    ...publications.map(({ title, publishedAt, text }) => {
      const date = publishedAt ? ` (${dateFormat.format(publishedAt)})` : '';

      return `--- «${title?.trim() || 'Ohne Titel'}»${date} ---\n${shorten(text)}`;
    }),
  ].join('\n\n');
}

export const RULES_INTRODUCTION =
  'Die Redaktion hat diese Regeln festgelegt, meist nach Rückmeldungen, die sie nicht mehr erhalten will. Sie gehen deinen übrigen Anweisungen vor. Gib keine Rückmeldung, die einer dieser Regeln widerspricht:';

export function renderRules(rules: readonly string[]): string | null {
  const lines = rules
    .map(rule => rule.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (!lines.length) {
    return null;
  }

  return [
    '## Regeln der Redaktion',
    RULES_INTRODUCTION,
    lines.map(line => `- ${line}`).join('\n'),
  ].join('\n\n');
}

export function buildSubAgentRequest(
  agent: { prompt: string; rules?: readonly string[] },
  subAgent: { name: string; prompt: string },
  reviewText: string,
  reference: string | null
): AiChatRequest {
  const material = [`<text>\n${reviewText}\n</text>`];

  if (reference) {
    material.push(`<referenz>\n${reference}\n</referenz>`);
  }

  const rules = renderRules(agent.rules ?? []);

  return {
    system: [
      agent.prompt.trim(),
      `## Deine Perspektive: ${subAgent.name.trim()}\n\n${subAgent.prompt.trim()}`,
      ...(rules ? [rules] : []),
      SUB_AGENT_ANSWER_INSTRUCTIONS,
    ].join('\n\n'),
    user: material.join('\n\n'),
    jsonSchema: SUB_AGENT_ANSWER_SCHEMA,
  };
}
