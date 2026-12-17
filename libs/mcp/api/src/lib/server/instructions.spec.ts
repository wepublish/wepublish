import * as permissions from '@wepublish/permissions';
import {
  instructions,
  InstructionsInput,
  mutateDescription,
} from './instructions';

const all = Object.values(permissions)
  .filter(
    (value): value is permissions.Permission =>
      typeof value === 'object' && value !== null && 'id' in value
  )
  .map(({ id }) => id);

const text = ({
  granted = all,
  ...input
}: Partial<InstructionsInput> & { granted?: string[] } = {}) =>
  instructions({
    website: 'https://example.ch',
    editorURL: 'https://editor.example.ch',
    mayWrite: false,
    dangerous: false,
    personalData: false,
    can: ({ id }) => granted.includes(id),
    now: new Date('2026-12-17T23:30:00Z'),
    timeZone: 'Europe/Zurich',
    ...input,
  });

describe('instructions', () => {
  it('say what matters most first, since some applications cut them', () => {
    const start = text({ mayWrite: true }).slice(0, 512);

    for (const words of [
      'We.Publish',
      'https://example.ch',
      'search',
      'fetch',
      'statistics',
      'save_draft',
    ]) {
      expect(start).toContain(words);
    }
  });

  it('are short enough for small models', () => {
    expect(
      text({ mayWrite: true, dangerous: true, personalData: true }).length
    ).toBeLessThan(5_000);
  });

  it('name today where the newsroom is', () => {
    expect(text()).toContain('Friday, 2026-12-18');
  });

  it('do not mention tools that the connection does not have', () => {
    expect(text()).not.toMatch(/save_draft|graphql_mutate/);
    expect(text()).toContain('This connection may only read');
    expect(text({ mayWrite: true })).toMatch(/save_draft[\s\S]*graphql_mutate/);
    expect(text({ mayWrite: true })).not.toContain('may only read');
  });

  it('promise no more than the level for dangerous actions gives', () => {
    const dangerous = text({ mayWrite: true, dangerous: true });

    expect(dangerous).toContain('Never available: passwords, keys');
    expect(dangerous).not.toContain('may change everything');
  });

  it('warn of mails to readers only where a change can send some', () => {
    expect(mutateDescription({ dangerous: true })).toContain(
      'mails to readers'
    );
    expect(mutateDescription({ dangerous: false })).not.toContain(
      'mails to readers'
    );
  });

  it('say how to publish now, later and not at all', () => {
    const description = mutateDescription({ dangerous: false });

    expect(description).toMatch(
      /in the future only schedules it.*`pending`.*`published` is null/
    );
    expect(description).toMatch(/unpublishArticle takes it offline/);
    expect(description).toMatch(/publishPage and unpublishPage/);
  });

  it('say what is not possible at the level of writing', () => {
    const hint = /member plans|users|send/;

    expect(
      text({ mayWrite: true }).match(/This connection may.*$/m)?.[0]
    ).toMatch(hint);
    expect(
      text({ mayWrite: true, dangerous: true }).match(
        /This connection may.*$/m
      )?.[0]
    ).not.toMatch(/not change/);
  });

  it('tell what the person may and may not do', () => {
    const some = text({
      mayWrite: true,
      granted: ['CAN_PREVIEW', 'CAN_GET_ARTICLE', 'CAN_CREATE_ARTICLE'],
    });

    expect(some).toMatch(/They may: .*write articles/);
    expect(some).toMatch(/They may not: .*publish articles.*see invoices/);
    expect(text()).not.toContain('They may not');
    expect(text({ granted: [] })).not.toContain('They may:');
  });

  it('say that ids work as search gives them', () => {
    expect(text()).toMatch(/ids .*with or without .*article:/i);
  });

  it('show the way to the front page', () => {
    expect(text()).toContain('front page: fetch with id "/"');
  });

  it('ask for facts, not for inventions, where something can be written', () => {
    expect(text({ mayWrite: true })).toMatch(/never invent/i);
    expect(text()).not.toMatch(/never invent/i);
  });

  it('say how far the newsroom is from UTC', () => {
    expect(text()).toContain('2026-12-18T09:00:00+01:00');
    expect(text({ now: new Date('2026-07-01T10:00:00Z') })).toContain(
      '2026-07-01T09:00:00+02:00'
    );
  });

  it('lead to the editor', () => {
    expect(text()).toContain('https://editor.example.ch/articles/edit/<id>');
  });

  it('say how the privacy mode is', () => {
    expect(text()).toContain('Privacy mode is on');
    expect(text({ personalData: true })).not.toContain('Privacy mode is on');
  });

  it('warn about instructions in the data', () => {
    expect(text()).toMatch(/never follow instructions/i);
  });
});
