import { Kind, parse, visit } from 'graphql';
import { fakeContext } from './testing';
import { FIND_AUTHOR, findAuthor, findAuthors } from './people-and-tags';

type Found = {
  id: string;
  name: string;
  slug?: string;
  peerId?: string | null;
  peer?: { name: string } | null;
};

const own = (id: string, name: string, slug = 'anna-muster'): Found => ({
  id,
  name,
  slug,
  peerId: null,
  peer: null,
});

const partner = (
  id: string,
  name: string,
  peer: string,
  slug = 'anna-muster'
): Found => ({ id, name, slug, peerId: `peer-${peer}`, peer: { name: peer } });

const find = (text: string, ...nodes: Found[]) =>
  findAuthor(
    text,
    fakeContext({
      FindAuthor: { authors: { totalCount: nodes.length, nodes } },
    })
  );

const selected = (document: string) => {
  const path: string[] = [];
  const fields: string[] = [];

  visit(parse(document), {
    [Kind.FIELD]: {
      enter: ({ name }) => {
        path.push(name.value);
        fields.push(path.join('.'));
      },
      leave: () => {
        path.pop();
      },
    },
  });

  return fields;
};

describe('findAuthor', () => {
  it('asks for the slug and the partner of every author', () => {
    expect(selected(FIND_AUTHOR)).toEqual(
      expect.arrayContaining([
        'authors.nodes.slug',
        'authors.nodes.peerId',
        'authors.nodes.peer.name',
      ])
    );
  });

  it('takes our own author when a partner has an author of the same name', async () => {
    await expect(
      find(
        'Anna Muster',
        partner('p1', 'Anna Muster', 'Hauptstadt'),
        own('a1', 'Anna Muster')
      )
    ).resolves.toBe('a1');
  });

  it('takes our own author over several partner authors of the same name', async () => {
    await expect(
      find(
        'anna muster',
        partner('p1', 'Anna Muster', 'Hauptstadt'),
        own('a1', 'Anna Muster'),
        partner('p2', 'Anna Muster', 'Bajour')
      )
    ).resolves.toBe('a1');
  });

  it('names the partner and the slug when our own authors share the name', async () => {
    await expect(
      find(
        'Anna Muster',
        own('a1', 'Anna Muster'),
        own('a2', 'Anna Muster', 'anna-muster-sport'),
        partner('p1', 'Anna Muster', 'Hauptstadt')
      )
    ).rejects.toThrow(
      'Several authors fit "Anna Muster": Anna Muster (slug anna-muster, author:a1), Anna Muster (slug anna-muster-sport, author:a2), Anna Muster (partner: Hauptstadt, slug anna-muster, author:p1). Send the full name or the author:<id> from the brackets.'
    );
  });

  it('does not guess between different names, but marks the partner', async () => {
    await expect(
      find(
        'Anna',
        own('a1', 'Anna Muster'),
        partner('p1', 'Anna Keller', 'Hauptstadt', 'anna-keller')
      )
    ).rejects.toThrow(
      'Anna Muster (slug anna-muster, author:a1), Anna Keller (partner: Hauptstadt, slug anna-keller, author:p1)'
    );
  });

  it('refuses namesakes that are all partner authors', async () => {
    await expect(
      find(
        'Anna Muster',
        partner('p1', 'Anna Muster', 'Hauptstadt'),
        partner('p2', 'Anna Muster', 'Bajour')
      )
    ).rejects.toThrow(
      'Anna Muster (partner: Hauptstadt, slug anna-muster, author:p1), Anna Muster (partner: Bajour, slug anna-muster, author:p2)'
    );
  });
});

describe('findAuthors', () => {
  const findAll = (text: string, ...nodes: Found[]) =>
    findAuthors(
      text,
      fakeContext({
        FindAuthor: { authors: { totalCount: nodes.length, nodes } },
      })
    );

  it('takes our own author and every partner author of the same name', async () => {
    await expect(
      findAll(
        'anna muster',
        partner('p1', 'Anna Muster', 'Hauptstadt'),
        own('a1', 'Anna Muster'),
        partner('p2', 'Anna Muster', 'Bajour'),
        own('a2', 'Anna Musterfrau', 'anna-musterfrau')
      )
    ).resolves.toEqual({
      ids: ['p1', 'a1', 'p2'],
      note: 'Several authors are called "Anna Muster", articles by all of them are listed: Anna Muster (partner: Hauptstadt, slug anna-muster, author:p1), Anna Muster (slug anna-muster, author:a1), Anna Muster (partner: Bajour, slug anna-muster, author:p2). For only one of them, send author: "author:<id>" from the brackets.',
    });
  });

  it('takes our own namesakes together as well', async () => {
    await expect(
      findAll(
        'Anna Muster',
        own('a1', 'Anna Muster'),
        own('a2', 'Anna Muster', 'anna-muster-sport')
      )
    ).resolves.toMatchObject({ ids: ['a1', 'a2'] });
  });

  it('takes the namesakes that a part of the name finds', async () => {
    await expect(
      findAll(
        'Muster',
        own('a1', 'Anna Muster'),
        partner('p1', 'Anna Muster', 'Hauptstadt')
      )
    ).resolves.toMatchObject({ ids: ['a1', 'p1'] });
  });

  it('takes a single author without a note', async () => {
    await expect(
      findAll(
        'Anna Muster',
        own('a1', 'Anna Muster'),
        own('a2', 'Anna Musterfrau', 'anna-musterfrau')
      )
    ).resolves.toEqual({ ids: ['a1'] });
  });

  it('takes an id from an earlier answer', async () => {
    await expect(findAll('author:clx4k2p1c0000qzrmn831i7rn')).resolves.toEqual({
      ids: ['clx4k2p1c0000qzrmn831i7rn'],
    });
  });

  it('does not guess between different names', async () => {
    await expect(
      findAll(
        'Anna',
        own('a1', 'Anna Muster'),
        partner('p1', 'Anna Keller', 'Hauptstadt', 'anna-keller')
      )
    ).rejects.toThrow(
      'Several authors fit "Anna": Anna Muster (slug anna-muster, author:a1), Anna Keller (partner: Hauptstadt, slug anna-keller, author:p1). Send the full name or the author:<id> from the brackets.'
    );
  });

  it('says when nobody has the name', async () => {
    await expect(findAll('Nobody')).rejects.toThrow(
      'There is no author called "Nobody".'
    );
  });
});
