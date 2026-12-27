import { SUB_AGENT_ANSWER_INSTRUCTIONS } from './findings';
import { buildSubAgentRequest, RULES_INTRODUCTION } from './prompts';

describe('buildSubAgentRequest', () => {
  const agent = { prompt: '  Du bist der Redigier-Assistent.  ' };
  const subAgent = { name: 'Faktencheck', prompt: ' Prüfe die Fakten. ' };

  it('puts the shared prompt, the sub-agent and the answer format into the system prompt', () => {
    const { system } = buildSubAgentRequest(agent, subAgent, 'Der Text');

    expect(system).toBe(
      [
        'Du bist der Redigier-Assistent.',
        '## Deine Perspektive: Faktencheck\n\nPrüfe die Fakten.',
        SUB_AGENT_ANSWER_INSTRUCTIONS,
      ].join('\n\n')
    );
  });

  it('puts the newsroom rules between the perspective and the answer format', () => {
    const { system } = buildSubAgentRequest(
      {
        ...agent,
        rules: [
          ' «Bund/BZ» nicht beanstanden;\n  die Leserschaft kennt die Abkürzung. ',
          '   ',
          'Keine Rückmeldung zu Helvetismen.',
        ],
      },
      subAgent,
      'Der Text'
    );

    expect(system).toBe(
      [
        'Du bist der Redigier-Assistent.',
        '## Deine Perspektive: Faktencheck\n\nPrüfe die Fakten.',
        [
          '## Regeln der Redaktion',
          RULES_INTRODUCTION,
          '- «Bund/BZ» nicht beanstanden; die Leserschaft kennt die Abkürzung.\n- Keine Rückmeldung zu Helvetismen.',
        ].join('\n\n'),
        SUB_AGENT_ANSWER_INSTRUCTIONS,
      ].join('\n\n')
    );
    expect(RULES_INTRODUCTION).toContain(
      'gehen deinen übrigen Anweisungen vor'
    );
    // They exempt a passage from criticism, and the text is measured by them.
    expect(RULES_INTRODUCTION).toContain('widerspricht');
    expect(RULES_INTRODUCTION).toContain('Weicht der Text von einer Regel ab');
  });

  it('leaves the rules section out when no rule has any text', () => {
    const { system } = buildSubAgentRequest(
      { ...agent, rules: ['  '] },
      subAgent,
      'Der Text'
    );

    expect(system).not.toContain('Regeln der Redaktion');
  });

  it('hands over the text as data', () => {
    const { user } = buildSubAgentRequest(agent, subAgent, 'Der Text');

    expect(user).toBe('<text>\nDer Text\n</text>');
  });

  it('asks for the answer schema', () => {
    const { jsonSchema } = buildSubAgentRequest(agent, subAgent, 'Der Text');

    expect(jsonSchema).toMatchObject({ required: ['summary', 'findings'] });
  });
});
