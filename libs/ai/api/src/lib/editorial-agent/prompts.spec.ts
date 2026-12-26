import { SUB_AGENT_ANSWER_INSTRUCTIONS } from './findings';
import {
  buildSubAgentRequest,
  MAX_REFERENCE_LENGTH,
  renderReference,
  RULES_INTRODUCTION,
} from './prompts';

describe('buildSubAgentRequest', () => {
  const agent = { prompt: '  Du bist der Redigier-Agent.  ' };
  const subAgent = { name: 'Faktencheck', prompt: ' Prüfe die Fakten. ' };

  it('puts the shared prompt, the sub-agent and the answer format into the system prompt', () => {
    const { system } = buildSubAgentRequest(agent, subAgent, 'Der Text', null);

    expect(system).toBe(
      [
        'Du bist der Redigier-Agent.',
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
      'Der Text',
      null
    );

    expect(system).toBe(
      [
        'Du bist der Redigier-Agent.',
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
  });

  it('leaves the rules section out when no rule has any text', () => {
    const { system } = buildSubAgentRequest(
      { ...agent, rules: ['  '] },
      subAgent,
      'Der Text',
      null
    );

    expect(system).not.toContain('Regeln der Redaktion');
  });

  it('hands over the text as data', () => {
    const { user } = buildSubAgentRequest(agent, subAgent, 'Der Text', null);

    expect(user).toBe('<text>\nDer Text\n</text>');
  });

  it('adds the reference after the text when there is one', () => {
    const { user } = buildSubAgentRequest(
      agent,
      subAgent,
      'Der Text',
      'Frühere Texte'
    );

    expect(user).toBe(
      '<text>\nDer Text\n</text>\n\n<referenz>\nFrühere Texte\n</referenz>'
    );
  });

  it('asks for the answer schema', () => {
    const { jsonSchema } = buildSubAgentRequest(
      agent,
      subAgent,
      'Der Text',
      null
    );

    expect(jsonSchema).toMatchObject({ required: ['summary', 'findings'] });
  });
});

describe('renderReference', () => {
  it('is nothing without publications', () => {
    expect(renderReference([], true)).toBeNull();
  });

  it('says whose publications they are', () => {
    const publication = {
      title: 'Der Wolf ist zurück',
      publishedAt: new Date('2026-03-04T10:00:00Z'),
      text: 'Im Calancatal …',
    };

    expect(renderReference([publication], true)).toBe(
      [
        'Frühere Publikationen derselben Autor:innen, nur zum Vergleich von Stil und Tonalität:',
        '--- «Der Wolf ist zurück» (4.3.2026) ---\nIm Calancatal …',
      ].join('\n\n')
    );
    expect(renderReference([publication], false)).toContain(
      'Frühere Publikationen des Mediums'
    );
  });

  it('cuts a long publication short', () => {
    const reference = renderReference(
      [
        {
          title: null,
          publishedAt: null,
          text: 'a'.repeat(MAX_REFERENCE_LENGTH + 10),
        },
      ],
      true
    );

    expect(reference).toContain(`--- «Ohne Titel» ---\n${'a'.repeat(10)}`);
    expect(reference?.endsWith(`${'a'.repeat(10)} […]`)).toBe(true);
    expect(reference).not.toContain('a'.repeat(MAX_REFERENCE_LENGTH + 1));
  });
});
