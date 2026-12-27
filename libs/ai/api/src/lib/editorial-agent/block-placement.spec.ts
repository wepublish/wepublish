import { changedQuotes, newTextShare, placeBlocks } from './block-placement';

const title = (text: string, lead = '') => ({
  type: 'title',
  title: text,
  lead,
});
const image = (caption = '') => ({ type: 'image', caption });
const body = (text: string) => ({
  type: 'richText',
  richText: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  },
});

const intro = body('Die Stadt kürzt Publibike vorerst die Mittel.');
const outro = body('Im Frühling folgt der Härtetest für die Velos.');

describe('placeBlocks', () => {
  it('finds every block of an unchanged text where it was', () => {
    const blocks = [title('Bern spart'), image(), intro, outro];

    expect(placeBlocks(blocks, blocks)).toEqual([0, 1, 2, 3]);
  });

  it('follows blocks that were moved, added and removed', () => {
    expect(
      placeBlocks(
        [title('Bern spart'), intro, outro],
        [outro, body('Ganz neu.'), title('Bern spart')]
      )
    ).toEqual([2, null, 0]);
  });

  it('recognises a block whose text was revised', () => {
    expect(
      placeBlocks(
        [intro, outro],
        [
          body('Neu davor, ohne Bezug.'),
          body('Im Frühling folgt der grosse Härtetest für alle Velos.'),
          body('Die Stadt Bern kürzt Publibike die Mittel.'),
        ]
      )
    ).toEqual([2, 1]);
  });

  it('recognises the only title even when it was written anew', () => {
    expect(
      placeBlocks([title('Bern spart'), intro], [title('Weniger Geld'), intro])
    ).toEqual([0, 1]);
  });

  it('gives a place away only once', () => {
    expect(placeBlocks([intro, intro], [intro])).toEqual([0, null]);
  });

  it('never matches blocks of different types', () => {
    expect(placeBlocks([image('Ein Velo')], [body('Ein Velo')])).toEqual([
      null,
    ]);
  });

  it('copes with blocks that are none', () => {
    expect(placeBlocks(null, [intro])).toEqual([]);
    expect(placeBlocks([null, intro], [intro])).toEqual([null, 0]);
  });
});

const version = (...blocks: unknown[]) => ({
  title: 'Bern spart',
  lead: 'Weniger Geld für Publibike.',
  blocks,
});

describe('changedQuotes', () => {
  const quoted = (quote: string | null) => ({ quote });
  const kept = quoted('«kürzt Publibike» vorerst');
  const reworded = quoted('folgt der Härtetest');
  const paraphrased = quoted('Der Härtetest kommt im Frühjahr');
  const metadata = quoted('Weniger Geld');
  const whole = quoted(null);
  const findings = [kept, reworded, paraphrased, metadata, whole];

  it('names only the findings whose passage is no longer there', () => {
    expect(
      changedQuotes(
        findings,
        version(intro, outro),
        version(body('Im Frühling kommt der Härtetest für die Velos.'), intro)
      )
    ).toEqual([reworded]);
  });

  it('notices a changed lead', () => {
    expect(
      changedQuotes(findings, version(intro, outro), {
        ...version(intro, outro),
        lead: 'Neu.',
      })
    ).toEqual([metadata]);
  });

  it('does not mistake part of a word for the passage', () => {
    expect(
      changedQuotes(
        [quoted('Velo')],
        version(body('Das Velo.')),
        version(body('Das Veloverleihsystem.'))
      )
    ).toHaveLength(1);
  });
});

describe('newTextShare', () => {
  it('is nothing for a text that was only moved around or shortened', () => {
    expect(newTextShare(version(intro, outro), version(outro, intro))).toBe(0);
    expect(newTextShare(version(intro, outro), version(intro))).toBe(0);
  });

  it('grows with the text the review has not seen', () => {
    const before = { blocks: [body('eins zwei drei')] };
    const after = { blocks: [body('eins zwei drei vier')] };

    expect(newTextShare(before, after)).toBe(25);
    expect(newTextShare({ blocks: [] }, after)).toBe(100);
    expect(newTextShare(before, { blocks: [] })).toBe(0);
  });
});
