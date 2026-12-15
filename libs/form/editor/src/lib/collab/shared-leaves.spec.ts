import { z } from 'zod/v4';

import { formFields } from '../form-fields';
import { sharedLeaves } from './shared-leaves';

describe('sharedLeaves', () => {
  it('shares strings, textareas and rich text, and nothing else', () => {
    const schema = z.object({
      name: z.string(),
      email: z.email().nullish(),
      lead: formFields.textarea().optional(),
      body: formFields.richText().nullish(),
      seo: z.object({ description: z.string(), weight: z.number() }),
      token: formFields.secret(),
      plainSecret: z.string().meta({ secret: true }),
      count: z.number(),
      startsAt: z.date(),
      status: z.enum(['draft', 'live']),
      color: formFields.color(),
      page: formFields.page(),
      keywords: z.array(z.string()),
      links: z.array(z.object({ label: z.string() })),
      address: z.object({ street: z.string() }).nullable(),
    });

    expect([...sharedLeaves(schema)]).toEqual([
      ['name', 'text'],
      ['email', 'text'],
      ['lead', 'text'],
      ['body', 'richText'],
      ['seo.description', 'text'],
    ]);
  });

  it('keeps every key of a discriminated union root whole', () => {
    const schema = z.discriminatedUnion('type', [
      z.object({ type: z.literal('a'), title: z.string() }),
      z.object({ type: z.literal('b'), body: formFields.richText() }),
    ]);

    expect(sharedLeaves(schema).size).toBe(0);
  });
});
