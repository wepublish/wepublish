import { z } from 'zod/v4';
import { withKind } from './kind';
import { formLeafPaths } from './form-leaf-paths';

describe('formLeafPaths', () => {
  it('flattens required plain objects into their leaves', () => {
    const schema = z.object({
      title: z.string(),
      seo: z.object({
        description: z.string(),
        social: z.object({ image: z.string().optional() }),
      }),
    });

    expect(formLeafPaths(schema)).toEqual([
      'title',
      'seo.description',
      'seo.social.image',
    ]);
  });

  it('keeps arrays, unions, dates and custom kinds atomic', () => {
    const schema = z.object({
      tags: z.array(z.object({ name: z.string() })),
      block: z.discriminatedUnion('type', [
        z.object({ type: z.literal('a'), a: z.string() }),
        z.object({ type: z.literal('b'), b: z.string() }),
      ]),
      starts: z.date(),
      image: withKind(z.object({ id: z.string() }), 'image'),
    });

    expect(formLeafPaths(schema)).toEqual(['tags', 'block', 'starts', 'image']);
  });

  it('keeps nullable and optional groups atomic', () => {
    const schema = z.object({
      address: z.object({ street: z.string() }).nullable(),
      extra: z.object({ note: z.string() }).optional(),
      fixed: z.object({ note: z.string() }).default({ note: '' }),
    });

    expect(formLeafPaths(schema)).toEqual(['address', 'extra', 'fixed.note']);
  });

  it('leaves out secret fields and secret groups', () => {
    const schema = z.object({
      name: z.string(),
      password: z.string().meta({ secret: true }).optional(),
      keys: z
        .object({ api: z.string(), webhook: z.string() })
        .meta({ secret: true }),
      settings: z.object({
        token: z.string().meta({ secret: true }),
        url: z.string(),
      }),
    });

    expect(formLeafPaths(schema)).toEqual(['name', 'settings.url']);
  });

  it.each([
    'password',
    'clientSecret',
    'accessToken',
    'apiKey',
    'api_key',
    'privateKey',
    'private_key',
    'credentials',
  ])('refuses %s unless it says whether it is secret', key => {
    expect(() => formLeafPaths(z.object({ [key]: z.string() }))).toThrow(key);
  });

  it('refuses a secret-looking field inside a group or a union branch', () => {
    expect(() =>
      formLeafPaths(
        z.object({ provider: z.object({ webhookSecret: z.string() }) })
      )
    ).toThrow('provider.webhookSecret');
    expect(() =>
      formLeafPaths(
        z.discriminatedUnion('type', [
          z.object({ type: z.literal('a'), token: z.string() }),
        ])
      )
    ).toThrow('token');
  });

  it('shares a secret-looking field that says it is no secret', () => {
    const schema = z.object({
      apiTokenId: z.string().meta({ secret: false }),
    });

    expect(formLeafPaths(schema)).toEqual(['apiTokenId']);
  });

  it('treats each top-level key of a discriminated union root as a leaf', () => {
    const schema = z.discriminatedUnion('type', [
      z.object({ type: z.literal('a'), shared: z.string(), a: z.string() }),
      z.object({
        type: z.literal('b'),
        shared: z.string(),
        b: z.string().meta({ secret: true }),
      }),
    ]);

    expect(formLeafPaths(schema)).toEqual(['type', 'shared', 'a']);
  });
});
