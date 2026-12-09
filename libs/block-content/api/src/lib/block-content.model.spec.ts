import { BadRequestException } from '@nestjs/common';
import { BlockContentInput, mapBlockUnionMap } from './block-content.model';

const title = (timing: unknown) =>
  ({ title: { title: 'Title', timing } }) as unknown as BlockContentInput;

describe('mapBlockUnionMap', () => {
  it('keeps a valid timing', () => {
    const timing = { timeOfDay: { from: '22:00', to: '02:00' } };

    expect(mapBlockUnionMap(title(timing))).toMatchObject({ timing });
  });

  it('rejects a block with an invalid timing', () => {
    expect(() =>
      mapBlockUnionMap(title({ timeOfDay: { from: '9:00', to: '17:00' } }))
    ).toThrow(BadRequestException);
  });

  it('rejects an invalid timing nested in a flex block', () => {
    expect(() =>
      mapBlockUnionMap({
        flexBlock: {
          blockStyle: undefined,
          blocks: [
            {
              alignment: { i: '0', x: 0, y: 0, w: 1, h: 1, static: false },
              block: title({
                from: new Date('2026-01-06T00:00:00Z'),
                to: new Date('2026-01-05T00:00:00Z'),
              }),
            },
          ],
        },
      } as unknown as BlockContentInput)
    ).toThrow(BadRequestException);
  });
});

describe('mapBlockUnionMap filter rules', () => {
  const where = { tags: { some: { id: { in: ['tag-1'] } } } };
  const tooDeep = {
    AND: [{ OR: [{ NOT: [{ AND: [{ id: { in: ['item-1'] } }] }] }] }],
  };
  const teaserList = (rules: unknown, teaserType = 'article') =>
    ({
      teaserList: {
        teaserType,
        filter: { tags: [], where: rules },
      },
    }) as unknown as BlockContentInput;
  const teaserSlots = (rules: unknown) =>
    ({
      teaserSlots: {
        slots: [],
        autofillConfig: {
          enabled: true,
          teaserType: 'article',
          filter: { tags: [], where: rules },
        },
      },
    }) as unknown as BlockContentInput;

  it('keeps the rules of a teaser list', () => {
    expect(mapBlockUnionMap(teaserList(where))).toMatchObject({
      filter: { where },
    });
  });

  it('rejects teaser list rules beyond the limits', () => {
    expect(() => mapBlockUnionMap(teaserList(tooDeep))).toThrow(
      BadRequestException
    );
  });

  it('accepts teaser lists of other types as long as they have no rules', () => {
    expect(mapBlockUnionMap(teaserList(null, 'page'))).toMatchObject({
      teaserType: 'page',
    });
  });

  it('rejects rules on teaser lists of pages and events, which do not apply them yet', () => {
    expect(() => mapBlockUnionMap(teaserList(where, 'page'))).toThrow(
      'Filter rules only apply to teaser lists of articles.'
    );
    expect(() => mapBlockUnionMap(teaserList(where, 'event'))).toThrow(
      BadRequestException
    );
  });

  it('rejects rules on teaser slot autofill, which does not apply them yet', () => {
    expect(mapBlockUnionMap(teaserSlots(null))).toMatchObject({
      autofillConfig: { enabled: true },
    });
    expect(() => mapBlockUnionMap(teaserSlots(where))).toThrow(
      'Filter rules only apply to teaser lists of articles.'
    );
  });
});
