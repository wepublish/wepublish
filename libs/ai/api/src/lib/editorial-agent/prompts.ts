import { AiChatRequest } from '../chat/ai-chat.model';
import {
  SUB_AGENT_ANSWER_INSTRUCTIONS,
  SUB_AGENT_ANSWER_SCHEMA,
} from './findings';

export const RULES_INTRODUCTION =
  'So arbeitet diese Redaktion. Diese Regeln gehen deinen übrigen Anweisungen vor. Gib keine Rückmeldung, die einer von ihnen widerspricht. Weicht der Text von einer Regel ab, melde es nur, wenn sie zu deiner Perspektive gehört:';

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
  reviewText: string
): AiChatRequest {
  const rules = renderRules(agent.rules ?? []);

  return {
    system: [
      agent.prompt.trim(),
      `## Deine Perspektive: ${subAgent.name.trim()}\n\n${subAgent.prompt.trim()}`,
      ...(rules ? [rules] : []),
      SUB_AGENT_ANSWER_INSTRUCTIONS,
    ].join('\n\n'),
    user: `<text>\n${reviewText}\n</text>`,
    jsonSchema: SUB_AGENT_ANSWER_SCHEMA,
  };
}
