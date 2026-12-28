import {
  DEFAULT_EDITORIAL_AGENT,
  DEFAULT_EDITORIAL_AGENT_KEY,
  DEFAULT_SUB_AGENTS,
  defaultSubAgentPrompt,
} from './default-agents';

describe('default editorial assistant', () => {
  const active = DEFAULT_SUB_AGENTS.filter(subAgent => subAgent.active);
  const byKey = (key: string) =>
    DEFAULT_SUB_AGENTS.find(subAgent => subAgent.key === key);

  it('is found by a stable key and has a prompt of its own', () => {
    expect(DEFAULT_EDITORIAL_AGENT_KEY).toBe('default');
    expect(DEFAULT_EDITORIAL_AGENT.name).toBe('Redigier-Assistent');
    expect(DEFAULT_EDITORIAL_AGENT.prompt).toContain('Redigier-Assistent');
  });

  it('reviews the five requested aspects out of the box', () => {
    expect(active.map(subAgent => subAgent.key)).toEqual([
      'spelling',
      'facts',
      'style',
      'press-council',
      'language',
    ]);
  });

  it('ships further ideas switched off, so a review costs no more than asked for', () => {
    expect(
      DEFAULT_SUB_AGENTS.filter(subAgent => !subAgent.active).map(
        subAgent => subAgent.key
      )
    ).toEqual(['structure', 'reader', 'legal']);
  });

  it('gives every sub-agent a unique key, a name, a description and a prompt', () => {
    const keys = DEFAULT_SUB_AGENTS.map(subAgent => subAgent.key);

    expect(new Set(keys).size).toBe(keys.length);

    for (const subAgent of DEFAULT_SUB_AGENTS) {
      expect(subAgent.name.trim()).not.toBe('');
      expect(subAgent.description.trim()).not.toBe('');
      expect(subAgent.prompt.trim().length).toBeGreaterThan(200);
    }
  });

  it('measures the style by the rules of the newsroom, not by single articles', () => {
    expect(byKey('style')?.prompt).toContain('Regeln der Redaktion');
    expect(byKey('style')?.prompt).not.toMatch(/referenz/i);
  });

  it('speaks of assistants, never of agents', () => {
    for (const { name, description, prompt } of [
      { ...DEFAULT_EDITORIAL_AGENT, description: '' },
      ...DEFAULT_SUB_AGENTS,
    ]) {
      expect([name, description, prompt].join(' ')).not.toMatch(
        /\bAgent(en)?\b/
      );
    }
  });

  it('has the fact check flag claims to verify instead of ruling on them', () => {
    expect(byKey('facts')?.prompt).toContain('keinen Zugriff auf das Internet');
    expect(byKey('facts')?.prompt).toContain('zu prüfen');
  });

  it('names the guidelines of the Swiss Press Council by number', () => {
    const prompt = byKey('press-council')?.prompt ?? '';

    expect(prompt).toContain('Schweizer Presserat');
    expect(prompt).toContain('3.8');
    expect(prompt).toContain('7.4');
    expect(prompt).toContain('10.1');
  });

  it('follows Swiss orthography', () => {
    const texts = [
      DEFAULT_EDITORIAL_AGENT.prompt,
      ...DEFAULT_SUB_AGENTS.flatMap(subAgent => [
        subAgent.name,
        subAgent.description,
        subAgent.prompt,
      ]),
    ];

    for (const text of texts) {
      expect(text.replace(/«ß»/g, '')).not.toContain('ß');
    }
  });

  it('finds the shipped prompt of a sub-agent by its key', () => {
    expect(defaultSubAgentPrompt('spelling')).toBe(byKey('spelling')?.prompt);
    expect(defaultSubAgentPrompt('of-the-medium')).toBeNull();
    expect(defaultSubAgentPrompt(null)).toBeNull();
  });
});
