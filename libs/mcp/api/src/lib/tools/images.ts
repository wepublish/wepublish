import { CanGetImage } from '@wepublish/permissions';
import { OperationRefused } from '../graphql/operation-guard';
import { ToolContext } from './content-tool';
import { referenceOf } from './links';

const IMAGES_AT_ONCE = 20;

const nameOf = (index: number) => (index ? `id${index}` : 'id');
const fieldOf = (index: number) => (index ? `image${index}` : 'image');

export const findImages = (count: number) => {
  const indexes = Array.from({ length: count }, (_, index) => index);
  const variables = indexes
    .map(index => `$${nameOf(index)}: String!`)
    .join(', ');
  const fields = indexes
    .map(
      index =>
        `    ${index ? `${fieldOf(index)}: ` : ''}image(id: $${nameOf(index)}) {\n      id\n    }`
    )
    .join('\n');

  return `\n  query FindImage(${variables}) {\n${fields}\n  }\n`;
};

export const FIND_IMAGE = findImages(1);

export const imageIdOf = (value: string, context: ToolContext) => {
  const { type, id } = referenceOf(value, context) ?? {};

  if (!id || (type && type !== 'image')) {
    throw new OperationRefused(
      'Send as `image` the id of an image in the library, like image:…: find it with search and type: image. A new image comes into the library with upload_image.'
    );
  }

  return id;
};

export async function assertImages(ids: string[], context: ToolContext) {
  const wanted = [...new Set(ids)];

  if (wanted.length && !context.can(CanGetImage)) {
    throw new OperationRefused(
      'The signed-in person may not use images of the library. Leave them out and tell the person.'
    );
  }

  for (let start = 0; start < wanted.length; start += IMAGES_AT_ONCE) {
    const batch = wanted.slice(start, start + IMAGES_AT_ONCE);
    const { data, errors } = await context.ask<
      Record<string, { id: string } | null | undefined>
    >(
      findImages(batch.length),
      Object.fromEntries(batch.map((id, index) => [nameOf(index), id]))
    );
    const failed = new Set(errors.map(({ path }) => path?.[0]));
    const absent = batch.filter((_, index) => !data[fieldOf(index)]);
    const missing =
      batch.find((_, index) => failed.has(fieldOf(index))) ?? absent[0];

    if (absent.length) {
      throw new OperationRefused(
        `There is no image "${missing}" in the library. Find the right id with search and type: image; nothing was saved.`
      );
    }
  }
}
