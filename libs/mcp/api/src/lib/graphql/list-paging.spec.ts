import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSchema, parse } from 'graphql';
import { listHints } from './list-paging';
import { filterSchema } from './schema-filter';

const schema = filterSchema(
  buildSchema(
    readFileSync(
      join(__dirname, '../../../../../../apps/api-example/schema-v2.graphql'),
      'utf8'
    )
  ),
  { writeEnabled: false }
);

const hint = (source: string, path: string, shown = 12) =>
  listHints(schema, parse(source))(path, shown);

describe('listHints', () => {
  it('names the field whose skip pages a list of nodes', () => {
    expect(
      hint('{ articles(take: 50) { nodes { id } } }', 'articles.nodes')
    ).toBe('go on with skip of articles raised by 12');
    expect(
      hint('{ newest: articles(take: 50) { nodes { id } } }', 'newest.nodes')
    ).toBe('go on with skip of newest raised by 12');
  });

  it('names the field above when the list itself has no skip', () => {
    expect(
      hint(
        '{ phrase(query: "Wahl", take: 50) { articles { nodes { id } } } }',
        'phrase.articles.nodes'
      )
    ).toBe('go on with skip of phrase raised by 12');
  });

  it('pages a plain list that has skip', () => {
    expect(hint('{ banners(skip: 0, take: 50) { id } }', 'banners')).toBe(
      'go on with skip of banners raised by 12'
    );
  });

  it('points to the query that pages the same kind', () => {
    expect(
      hint('{ getImagesByTag(tag: "Wahl") { id } }', 'getImagesByTag')
    ).toBe('cannot be paged: page through images(skip:) instead');
  });

  it('never pages a list inside an entry by the list around it', () => {
    expect(
      hint(
        '{ articles(take: 50) { nodes { latest { blocks { __typename } } } } }',
        'articles.nodes.3.latest.blocks'
      )
    ).toBe('cannot be paged: read an article or page with fetch, in parts');
  });

  it('finds fields inside fragments', () => {
    expect(
      hint(
        '{ ...F } fragment F on Query { list: banners(skip: 0, take: 9) { id } }',
        'list'
      )
    ).toBe('go on with skip of list raised by 12');
  });

  it('says only that it cannot be paged when nothing pages it', () => {
    expect(hint('{ permissions { id } }', 'permissions')).toBe(
      'cannot be paged'
    );
  });
});
