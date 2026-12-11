import { Data } from '@puckeditor/core';

import {
  flattenDocument,
  inflateDocument,
  RICH,
  ROOT_ZONE,
} from './collab.codec';

const rich = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

const data: Data = {
  root: { props: { title: 'Page', lead: rich('Lead') } },
  content: [
    {
      type: 'Container',
      props: {
        id: 'c1',
        css: { padding: 1 },
        content: [
          { type: 'Title', props: { id: 't1', title: 'Hello' } },
          { type: 'RichText', props: { id: 'r1', text: rich('Body') } },
        ],
      },
    },
    {
      type: 'Slider',
      props: {
        id: 's1',
        items: [
          { content: [{ type: 'Title', props: { id: 't2', title: 'A' } }] },
          { content: [] },
        ],
      },
    },
  ],
};

describe('flattenDocument', () => {
  it('stores every block once and every slot as an ordered list of ids', () => {
    const flat = flattenDocument(data);

    expect([...flat.zones]).toEqual([
      [ROOT_ZONE, ['c1', 's1']],
      ['c1:content', ['t1', 'r1']],
      ['s1:items[0].content', ['t2']],
    ]);
    expect(JSON.parse(flat.blocks.get('c1') ?? '')).toEqual({
      type: 'Container',
      props: { id: 'c1', css: { padding: 1 }, content: [] },
    });
    expect(JSON.parse(flat.blocks.get('s1') ?? '')).toEqual({
      type: 'Slider',
      props: { id: 's1', items: [{ content: [] }, { content: [] }] },
    });
  });

  it('keeps rich text apart, keyed by its owner and path', () => {
    const flat = flattenDocument(data);

    expect([...flat.rich]).toEqual([
      ['root:lead', rich('Lead')],
      ['r1:text', rich('Body')],
    ]);
    expect(JSON.parse(flat.root)).toEqual({ title: 'Page', lead: RICH });
    expect(JSON.parse(flat.blocks.get('r1') ?? '').props.text).toEqual(RICH);
  });
});

describe('inflateDocument', () => {
  it('rebuilds the document it was flattened from', () => {
    const flat = flattenDocument(data);

    expect(inflateDocument(flat, key => flat.rich.get(key))).toEqual(data);
  });

  it('takes rich text from the shared values', () => {
    const flat = flattenDocument(data);
    const inflated = inflateDocument(flat, key =>
      key === 'r1:text' ? rich('Edited') : flat.rich.get(key)
    );

    expect(inflated.content[0].props.content[1].props.text).toEqual(
      rich('Edited')
    );
  });

  it('skips missing blocks, orphans and a block listed twice', () => {
    const flat = flattenDocument(data);

    flat.zones.set(ROOT_ZONE, ['c1', 'gone', 's1', 'c1']);
    flat.blocks.set(
      'orphan',
      JSON.stringify({ type: 'Title', props: { id: 'orphan' } })
    );

    expect(
      inflateDocument(flat, key => flat.rich.get(key)).content.map(
        item => item.props.id
      )
    ).toEqual(['c1', 's1']);
  });

  it('fills an empty slot a peer added the first block to', () => {
    const flat = flattenDocument(data);

    flat.zones.set('s1:items[1].content', ['t1']);
    flat.zones.set('c1:content', ['r1']);

    const slider = inflateDocument(flat, key => flat.rich.get(key)).content[1];

    expect(
      slider.props.items[1].content.map(
        (item: { props: { id: string } }) => item.props.id
      )
    ).toEqual(['t1']);
  });

  it('drops a slot whose array item is gone', () => {
    const flat = flattenDocument(data);

    flat.zones.set('s1:items[5].content', ['t1']);

    expect(
      inflateDocument(flat, key => flat.rich.get(key)).content[1].props.items
    ).toHaveLength(2);
  });
});
