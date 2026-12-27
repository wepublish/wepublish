import { createImageFilter } from './image.service';

const inAnyPlace = (word: string, tags: string[]) => ({
  OR: [
    ...['title', 'filename', 'description', 'source'].map(field => ({
      [field]: { contains: word, mode: 'insensitive' },
    })),
    { tags: { hasSome: tags } },
  ],
});

describe('the text filter of images', () => {
  it('wants every word in any of title, file name, description, source or tags', () => {
    expect(createImageFilter({ text: ' Velo  limmat' }).AND).toEqual(
      expect.arrayContaining([
        {
          AND: [
            inAnyPlace('Velo', ['Velo', 'velo', 'VELO']),
            inAnyPlace('limmat', ['limmat', 'Limmat', 'LIMMAT']),
          ],
        },
      ])
    );
  });

  it('finds a tag written in capitals', () => {
    expect(createImageFilter({ text: 'svp' }).AND).toEqual(
      expect.arrayContaining([
        { AND: [inAnyPlace('svp', ['svp', 'Svp', 'SVP'])] },
      ])
    );
  });

  it('filters nothing without words', () => {
    expect(createImageFilter({ text: '  ' })).toEqual(createImageFilter({}));
  });

  it('looks at ten words at most', () => {
    const { AND } = createImageFilter({ text: 'wort '.repeat(500) });

    expect(JSON.stringify(AND).match(/"title"/g)).toHaveLength(10);
  });
});
