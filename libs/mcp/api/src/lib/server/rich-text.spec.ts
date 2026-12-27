import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSchema } from 'graphql';
import { refuseBadRichText } from './rich-text';

const schema = buildSchema(
  readFileSync(
    join(__dirname, '../../../../../../apps/api-example/schema-v2.graphql'),
    'utf8'
  )
);

const PATCH = `mutation Patch($blocks: [BlockContentInput!]) {
  patchArticle(id: "a1", blocks: $blocks) { id }
}`;

const doc = (...content: unknown[]) => ({ type: 'doc', content });
const paragraph = (...content: unknown[]) => ({ type: 'paragraph', content });
const text = (value: string, marks?: unknown[]) => ({
  type: 'text',
  text: value,
  ...(marks ? { marks } : {}),
});

const refusalFor = (richText: unknown) =>
  refuseBadRichText({
    schema,
    source: PATCH,
    variables: {
      blocks: [{ title: { title: 'Titel' } }, { richText: { richText } }],
    },
  });

describe('rich text sent to graphql_mutate', () => {
  it('takes every node and mark the editor and the website know', () => {
    const marks = [
      'bold',
      'italic',
      'underline',
      'strike',
      'code',
      'superscript',
      'subscript',
      'highlight',
    ].map(type => ({ type }));

    expect(
      refusalFor(
        doc(
          { type: 'heading', attrs: { level: 2 }, content: [text('Titel')] },
          paragraph(
            text('fett', marks),
            { type: 'hardBreak' },
            text('Mail', [
              { type: 'link', attrs: { href: 'mailto:info@example.com' } },
            ]),
            text('rot', [{ type: 'textStyle', attrs: { color: '#f00' } }])
          ),
          paragraph(),
          { type: 'blockquote', content: [paragraph(text('Zitat'))] },
          { type: 'codeBlock', content: [text('x = 1')] },
          { type: 'horizontalRule' },
          {
            type: 'bulletList',
            content: [{ type: 'listItem', content: [paragraph(text('a'))] }],
          },
          {
            type: 'orderedList',
            content: [{ type: 'listItem', content: [paragraph(text('b'))] }],
          },
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: [
                  { type: 'tableHeader', content: [paragraph(text('h'))] },
                  { type: 'tableCell', content: [paragraph(text('c'))] },
                ],
              },
            ],
          }
        )
      )
    ).toBeUndefined();
  });

  it('refuses a link written as a node and shows how a link is written', () => {
    const refusal = refusalFor(
      doc(
        paragraph(text('Schreib uns: '), {
          type: 'link',
          attrs: { href: 'mailto:info@example.com' },
        })
      )
    );

    expect(refusal).toMatch(/^Nothing was changed: /);
    expect(refusal).toContain(
      'patchArticle blocks[1].richText.richText.content[0].content[1]'
    );
    expect(refusal).toContain('«link» is a mark, not a node');
    expect(refusal).toContain(
      '{"type":"text","text":"…","marks":[{"type":"link","attrs":{"href":"https://…"}}]}'
    );
    expect(refusal).toContain('the editor would open the whole text empty');
  });

  it.each([
    ['a text node without characters', text(''), 'needs "text"'],
    ['a text node without text', { type: 'text' }, 'needs "text"'],
    ['a text node with a number', { type: 'text', text: 3 }, 'needs "text"'],
    [
      'a node the editor does not know',
      { type: 'image', attrs: { src: 'https://example.com/a.jpg' } },
      '«image» is not a rich-text node',
    ],
    ['a node without type', { content: [] }, 'has no "type"'],
    ['a node that is not an object', 'Hallo', 'is not a node'],
    [
      'a mark the editor does not know',
      text('a', [{ type: 'color', attrs: { color: 'red' } }]),
      '«color» is not a mark',
    ],
    ['marks that are not a list', { ...text('a'), marks: {} }, '"marks"'],
    [
      'content that is not a list',
      { type: 'blockquote', content: paragraph(text('a')) },
      '"content"',
    ],
  ])('refuses %s', (_, node, problem) => {
    expect(refusalFor(doc(paragraph(text('a')), node))).toContain(problem);
  });

  it('refuses a value that is not a whole document', () => {
    expect(refusalFor(paragraph(text('a')))).toContain(
      'must be a document: {"type":"doc","content":[…]}'
    );
    expect(refusalFor([paragraph(text('a'))])).toContain('must be a document');
  });

  it('names the known nodes and marks', () => {
    expect(refusalFor(doc({ type: 'video' }))).toContain(
      'Nodes: doc, paragraph, text, heading'
    );
    expect(refusalFor(doc(text('a', [{ type: 'em' }])))).toContain(
      'Marks: bold, italic'
    );
  });

  it('checks rich text in arguments, written into the query and in lists', () => {
    expect(
      refuseBadRichText({
        schema,
        source: `mutation { createEvent(name: "Fest", startsAt: "2027-01-01T18:00:00Z", description: {type: "doc", content: [{type: "link"}]}) { id } }`,
        variables: {},
      })
    ).toContain('createEvent description.content[0]');

    expect(
      refuseBadRichText({
        schema,
        source: `mutation($items: [ListicleItemInput!]!) { patchArticle(id: "a1", blocks: [{listicle: {items: $items}}]) { id } }`,
        variables: {
          items: [
            { title: 'a', richText: doc(paragraph(text('ok'))) },
            { title: 'b', richText: doc(paragraph(text(''))) },
          ],
        },
      })
    ).toContain('blocks[0].listicle.items[1].richText.content[0].content[0]');
  });

  it('leaves alone what has no rich text or is not valid GraphQL', () => {
    expect(
      refuseBadRichText({
        schema,
        source: 'mutation { createTag(tag: "a", type: Article) { id } }',
        variables: {},
      })
    ).toBeUndefined();
    expect(
      refuseBadRichText({ schema, source: 'mutation {', variables: {} })
    ).toBeUndefined();
    expect(refusalFor(null)).toBeUndefined();
    expect(
      refuseBadRichText({
        schema,
        source: 'query { articles(take: 1) { totalCount } }',
        variables: {},
      })
    ).toBeUndefined();
  });
});
