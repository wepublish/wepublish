import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSchema, parse, validate } from 'graphql';
import { filterSchema } from '../graphql/schema-filter';
import { fetchContent } from './fetch';
import { saveDraft } from './save-draft';
import { search } from './search';
import { statistics } from './statistics';

const fullSchema = buildSchema(
  readFileSync(
    join(__dirname, '../../../../../../apps/api-example/schema-v2.graphql'),
    'utf8'
  )
);

const levels = [
  ['read', { writeEnabled: false }],
  ['write', { writeEnabled: true }],
  ['dangerous', { writeEnabled: true, dangerous: true }],
] as const;

const documentsOf = (tools: { name: string; documents: string[] }[]) =>
  tools.flatMap(({ name, documents }) =>
    documents.map(document => [name, document] as const)
  );

describe.each(levels)(
  'the documents of the tools at the level %s',
  (_, level) => {
    describe.each([true, false])('with personal data %s', personalData => {
      const schema = filterSchema(fullSchema, { ...level, personalData });

      it.each(
        documentsOf([
          search,
          fetchContent,
          statistics,
          ...(level.writeEnabled ? [saveDraft] : []),
        ])
      )('%s: %s', (_name, document) => {
        expect(
          validate(schema, parse(document)).map(({ message }) => message)
        ).toEqual([]);
      });
    });
  }
);
