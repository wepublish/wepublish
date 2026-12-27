import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildSchema,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isObjectType,
} from 'graphql';
import { reachableTypes } from '../testing/reachable-types';
import { filterSchema } from './schema-filter';

const HOW_TO_REVIEW = `
The GraphQL schema shows something new in privacy mode, or no longer shows something.
Decide for each new line whether it can tell who a reader or user is or what they
wrote: a name, an email, an address, a phone number, a birthday, a photo, a note,
free text, a payment identifier, an IP address, or a way to search or sort by one.
A mutation counts too if it puts somebody's name or photo where others see it,
takes away the link that keeps a photo hidden, or tells whether a person exists.
- If it can, add it to PERSONAL_FIELDS (or its whole type to PERSONAL_TYPES) in denylist.ts.
- If it cannot, accept it: run this spec again with -u and commit privacy-surface.txt.
Do not run -u before you have read every new line.
`;

const schema = filterSchema(
  buildSchema(
    readFileSync(
      join(__dirname, '../../../../../../apps/api-example/schema-v2.graphql'),
      'utf8'
    )
  ),
  { writeEnabled: true, dangerous: true }
);

const surface = reachableTypes(schema)
  .flatMap(type =>
    isObjectType(type) || isInterfaceType(type) ?
      Object.values(type.getFields()).flatMap(field => [
        `${type.name}.${field.name}`,
        ...field.args.map(arg => `${type.name}.${field.name}(${arg.name}:)`),
      ])
    : isInputObjectType(type) ?
      Object.keys(type.getFields()).map(name => `${type.name}.${name}`)
    : isEnumType(type) && /sort$/i.test(type.name) ?
      type.getValues().map(({ name }) => `${type.name}.${name}`)
    : []
  )
  .sort();

it('shows nothing in privacy mode that nobody reviewed', async () => {
  await expect(`${surface.join('\n')}\n`, HOW_TO_REVIEW).toMatchFileSnapshot(
    './privacy-surface.txt'
  );
});
