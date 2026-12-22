import { timeLimit } from '../content/time-limit';
import { OperationRefused } from '../graphql/operation-guard';
import { applyEdits } from './edits';

const text = [
  '[[block 0: title – Budget]]',
  'Der Gemeinderat sagt «Ja».',
  'Das Budget beträgt 3 Millionen – mehr als 2025\\*.',
  'Mehr dazu morgen. Mehr dazu morgen.',
].join('\n\n');

describe('applyEdits', () => {
  it('replaces what it finds once', () => {
    expect(
      applyEdits(text, [
        { find: '3 Millionen', replace: '4 Millionen' },
        { find: 'Der Gemeinderat', replace: 'Der **Gemeinderat**' },
      ])
    ).toBe(
      text
        .replace('3 Millionen', '4 Millionen')
        .replace('Der Gemeinderat', 'Der **Gemeinderat**')
    );
  });

  it('works on the result of the edit before', () => {
    expect(
      applyEdits(text, [
        { find: '3 Millionen', replace: '4 Millionen' },
        { find: '4 Millionen', replace: '5 Millionen' },
      ])
    ).toContain('5 Millionen');
  });

  it('takes the replacement literally', () => {
    expect(
      applyEdits(text, [{ find: '3 Millionen', replace: "$& $1 $'" }])
    ).toContain("beträgt $& $1 $' – mehr");
  });

  it.each([
    ['sagt "Ja"', 'other quotation marks'],
    ['3 Millionen - mehr', 'another dash'],
    ['als 2025*.', 'without the escape'],
    ['«Ja». Das   Budget', 'other white space'],
  ])('finds %s: %s', find => {
    expect(applyEdits(text, [{ find, replace: 'X' }])).toContain('X');
  });

  it('prefers what is exactly the same', () => {
    expect(applyEdits('a "b" «b»', [{ find: '"b"', replace: 'c' }])).toBe(
      'a c «b»'
    );
  });

  it.each([...'!#%&,:;<=>@_~'].map(sign => [sign]))(
    'minds no quotes and spaces in a sentence with %s',
    sign => {
      const sentence = `Er sagte${sign} dass «es» geht.`;

      expect(
        applyEdits(sentence, [
          { find: `Er  sagte${sign} dass "es" geht.`, replace: 'Nein.' },
        ])
      ).toBe('Nein.');
      expect(() =>
        applyEdits(sentence, [{ find: `Sie${sign} nicht`, replace: '' }])
      ).toThrow(/is not in the text/);
    }
  );

  it('is done with words that fit almost everywhere in a moment', () => {
    const started = performance.now();

    expect(() =>
      applyEdits(
        'a '.repeat(50_000),
        Array.from({ length: 50 }, () => ({
          find: `${'a  '.repeat(1500)}b`,
          replace: '',
        }))
      )
    ).toThrow(OperationRefused);
    expect(performance.now() - started).toBeLessThan(1500);
  }, 60_000);

  it('looks only as long as the time left for the whole call', () => {
    const within = timeLimit(400);
    const started = performance.now();
    const slow = { find: `${'a '.repeat(999)}b`, replace: '' };

    expect(() => applyEdits('a '.repeat(50_000), [slow], within)).toThrow(
      /takes too long. Send fewer words/
    );
    expect(() => applyEdits('a '.repeat(50_000), [slow], within)).toThrow(
      /too long to change here/
    );
    expect(performance.now() - started).toBeLessThan(700);
  }, 60_000);

  it('says what to do when the call had no time left for looking', () => {
    const within = timeLimit(20);
    const until = performance.now() + 30;

    while (performance.now() < until);

    expect(() =>
      applyEdits(text, [{ find: '3 Millionen', replace: '4' }], within)
    ).toThrow(/too long to change here.*nothing was saved.*editor/);
  });

  it('says if it is not there', () => {
    expect(() =>
      applyEdits(text, [{ find: 'Der Stadtrat', replace: '' }])
    ).toThrow(/"Der Stadtrat" is not in the text.*fetch/);
  });

  it('says if it is there more than once', () => {
    expect(() =>
      applyEdits(text, [{ find: 'Mehr dazu morgen.', replace: '' }])
    ).toThrow(/2 times.*more of the words around/);
  });

  it('refuses to look for nothing', () => {
    expect(() => applyEdits(text, [{ find: ' ', replace: 'x' }])).toThrow(
      /`find`/
    );
  });
});
