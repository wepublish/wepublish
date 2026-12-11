import {
  EditorBlockType,
  FullBlockFragment,
  TeaserListBlockSort,
  TeaserType,
  TeaserWhereInput,
} from '@wepublish/editor/api';

import {
  blockForQueryBlock,
  mapBlockValueToBlockInput,
  TeaserListBlockListValue,
} from './types';

const where: TeaserWhereInput = {
  OR: [
    { tags: { some: { id: { in: ['tag-1'] } } } },
    { id: { in: ['article-1'] } },
  ],
};

const editorBlock = (
  rules: TeaserWhereInput | null
): TeaserListBlockListValue => ({
  key: 'block-1',
  type: EditorBlockType.TeaserList,
  value: {
    title: 'Teasers',
    filter: { tags: ['tag-0'], tagObjects: [], where: rules },
    teaserType: TeaserType.Article,
    skip: 0,
    take: 6,
    sort: TeaserListBlockSort.PublishedAt,
    teasers: [],
  },
});

describe('teaser list block mapping', () => {
  it('sends the rules together with the tags', () => {
    expect(mapBlockValueToBlockInput(editorBlock(where))).toMatchObject({
      teaserList: { filter: { tags: ['tag-0'], where } },
    });
  });

  it('sends no rules when there are none', () => {
    expect(
      mapBlockValueToBlockInput(editorBlock(null)).teaserList?.filter
    ).toEqual({ tags: ['tag-0'] });
  });

  it('keeps the rules of a loaded block', () => {
    const block = blockForQueryBlock({
      __typename: 'TeaserListBlock',
      title: 'Teasers',
      disabled: false,
      blockStyle: null,
      blockStyleName: null,
      timing: null,
      skip: 0,
      take: 6,
      sort: TeaserListBlockSort.PublishedAt,
      teaserType: TeaserType.Article,
      filter: {
        __typename: 'TeaserListBlockFilter',
        tags: ['tag-0'],
        where,
        tagObjects: [],
      },
      teasers: [],
    } as unknown as FullBlockFragment);

    expect(block?.value).toMatchObject({ filter: { where } });
  });
});
