import { withPlainIds, withPlainIdsInDocument } from './plain-ids';

const uuid = '0b7f6c1e-2d3a-4b5c-8d9e-0f1a2b3c4d5e';
const cuid = 'cjld2cjxh0000qzrmn831i7rn';

describe('withPlainIdsInDocument', () => {
  it.each(['article', 'page', 'event', 'author', 'tag', 'image', 'comment'])(
    'turns a %s id from search into the id the API knows',
    kind => {
      expect(
        withPlainIdsInDocument(`{ a(id: "${kind}:${uuid}") { id } }`)
      ).toBe(`{ a(id: "${uuid}") { id } }`);
    }
  );

  it('does so for every id in the document, cuids too', () => {
    expect(
      withPlainIdsInDocument(
        `{ a(ids: ["article:${uuid}", "page:${cuid}"]) { id } }`
      )
    ).toBe(`{ a(ids: ["${uuid}", "${cuid}"]) { id } }`);
  });

  it('leaves a text that only mentions an id as it is', () => {
    const document = [
      `mutation { a(lead: """He wrote "article:${uuid}" in it""") { id } }`,
      `mutation { a(lead: "See \\"article:${uuid}\\"") { id } }`,
      `{ a(id: "See article:${uuid}") { id } }`,
      `{ a(id: "user:${uuid}") { id } }`,
    ];

    for (const source of document) {
      expect(withPlainIdsInDocument(source)).toBe(source);
    }
  });

  it('leaves a document it cannot read to the API, which says what is wrong', () => {
    const source = `{ a(id: "article:${uuid}") { b(text: "not closed) } }`;

    expect(withPlainIdsInDocument(source)).toBe(source);
  });
});

describe('withPlainIds', () => {
  it('turns ids in the variables into ids the API knows, however deep', () => {
    expect(
      withPlainIds({
        id: `article:${uuid}`,
        input: { tagIds: [`tag:${cuid}`], count: 3, done: null },
      })
    ).toEqual({ id: uuid, input: { tagIds: [cuid], count: 3, done: null } });
  });

  it('leaves texts that only mention an id as they are', () => {
    const variables = {
      lead: `He wrote article:${uuid} in it`,
      title: `"article:${uuid}"`,
    };

    expect(withPlainIds(variables)).toEqual(variables);
  });

  it('passes on variables that are not there', () => {
    expect(withPlainIds(undefined)).toBeUndefined();
  });
});
