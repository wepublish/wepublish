import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSchema } from 'graphql';
import { checkOperation } from '../graphql/operation-guard';
import { filterSchema } from '../graphql/schema-filter';
import { ToolContext } from './content-tool';
import { assertImages, FIND_IMAGE, findImages } from './images';
import { fakeContext } from './testing';

const fullSchema = buildSchema(
  readFileSync(
    join(__dirname, '../../../../../../apps/api-example/schema-v2.graphql'),
    'utf8'
  )
);

const library = (...known: string[]) =>
  fakeContext(
    {
      FindImage: (variables: Record<string, unknown>) =>
        Object.fromEntries(
          Object.entries(variables)
            .filter(([, id]) => known.includes(id as string))
            .map(([name, id]) => [
              name === 'id' ? 'image' : `image${name.slice(2)}`,
              { id },
            ])
        ),
    },
    { permissions: ['CAN_GET_IMAGE'] }
  );

describe('assertImages', () => {
  it('looks up all images of a call at once', async () => {
    const context = library('a', 'b', 'c');

    await assertImages(['a', 'b', 'a', 'c'], context);

    expect(context.asked).toEqual([
      { name: 'FindImage', variables: { id: 'a', id1: 'b', id2: 'c' } },
    ]);
  });

  it('asks for at most 20 images per query, the most one query may hold', async () => {
    const ids = Array.from({ length: 45 }, (_, index) => `i${index}`);
    const context = library(...ids);

    await assertImages(ids, context);

    expect(
      context.asked.map(({ variables }) => Object.keys(variables).length)
    ).toEqual([20, 20, 5]);
  });

  it('sends a single image as before', async () => {
    const context = library('a');

    await assertImages(['a'], context);

    expect(findImages(1)).toBe(FIND_IMAGE);
    expect(context.asked).toEqual([
      { name: 'FindImage', variables: { id: 'a' } },
    ]);
  });

  it('names the image that is not in the library', async () => {
    await expect(
      assertImages(['a', 'gone', 'c'], library('a', 'c'))
    ).rejects.toThrow(
      /There is no image "gone" in the library.*search and type: image/
    );
  });

  it('names the missing image when the whole answer is empty, as GraphQL does for a missing Image!', async () => {
    const context = {
      ...library(),
      ask: (async () => ({
        data: {},
        errors: [
          { message: 'Image with id b was not found.', path: ['image1'] },
        ],
      })) as unknown as ToolContext['ask'],
    };

    await expect(assertImages(['a', 'b'], context)).rejects.toThrow(
      /There is no image "b"/
    );
  });

  it('asks nothing without images', async () => {
    const context = fakeContext({});

    await assertImages([], context);

    expect(context.asked).toEqual([]);
  });

  it('refuses images to a person who may not use them', async () => {
    await expect(assertImages(['a'], fakeContext({}))).rejects.toThrow(
      /may not use images/
    );
  });

  it.each([
    ['read', { writeEnabled: false }],
    ['write', { writeEnabled: true }],
  ] as const)(
    'passes the operation guard with 20 images at the level %s, with privacy mode',
    (_level, level) => {
      expect(() =>
        checkOperation({
          source: findImages(20),
          kind: 'query',
          variables: Object.fromEntries(
            Array.from({ length: 20 }, (_, index) => [
              index ? `id${index}` : 'id',
              `i${index}`,
            ])
          ),
          fullSchema,
          filteredSchema: filterSchema(fullSchema, {
            ...level,
            personalData: false,
          }),
          maxDepth: 10,
          maxComplexity: 5000,
        })
      ).not.toThrow();
    }
  );
});
