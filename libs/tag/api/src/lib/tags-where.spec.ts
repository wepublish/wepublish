import { compileTagsWhere } from './tags-where';

describe('compileTagsWhere', () => {
  it('filters on the tag ids of the join table', () => {
    expect(
      compileTagsWhere({
        some: { id: { in: ['politics', 'economy'] } },
        none: { id: { equals: 'opinion' } },
      })
    ).toEqual({
      tags: {
        some: { tagId: { in: ['politics', 'economy'] } },
        none: { tagId: { equals: 'opinion' } },
      },
    });
  });

  it('returns no filter when neither side is given', () => {
    expect(compileTagsWhere({})).toBeUndefined();
  });
});
