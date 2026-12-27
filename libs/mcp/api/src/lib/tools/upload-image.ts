import { CanCreateImage } from '@wepublish/permissions';
import { OperationRefused } from '../graphql/operation-guard';
import { ContentTool, withoutEmpty } from './content-tool';
import { editorLink } from './links';

export type UploadImageInput = {
  url: string;
  title: string;
  source?: string;
  description?: string;
  license?: string;
  tags?: string[];
};

export type UploadImageOutput = {
  id: string;
  title: string;
  url: string;
  size: string;
  note?: string;
  next: string;
};

const UPLOAD = /* GraphQL */ `
  mutation UploadImage(
    $url: String!
    $title: String
    $source: String
    $description: String
    $license: String
    $tags: [String!]! = []
  ) {
    uploadImageFromUrl(
      url: $url
      title: $title
      source: $source
      description: $description
      license: $license
      tags: $tags
    ) {
      id
      title
      width
      height
    }
  }
`;

export const uploadImage: ContentTool<UploadImageInput, UploadImageOutput> = {
  name: 'upload_image',
  title: 'Add an image to the library',
  description:
    'Loads an image from a public link into the library of images, to use it in articles. Only with a link the person gave you; look in the library first with search and type: image. It cannot take files from a chat or a computer: those the person uploads in the editor.',
  inputSchema: {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        minLength: 1,
        maxLength: 2000,
        description:
          'The https link to the image file itself, not to a page that shows it. JPEG, PNG, WebP, GIF or AVIF, at most 20 MB.',
      },
      title: {
        type: 'string',
        minLength: 1,
        maxLength: 300,
        description: 'What it shows, in a few words.',
      },
      source: {
        type: 'string',
        maxLength: 300,
        description:
          'The credit readers see, e.g. the photographer. Never make one up: ask the person.',
      },
      description: {
        type: 'string',
        maxLength: 2000,
        description: 'Text for people who cannot see the image.',
      },
      license: { type: 'string', maxLength: 300 },
      tags: {
        type: 'array',
        maxItems: 30,
        items: { type: 'string', maxLength: 100 },
        description: 'Words to find it by.',
      },
    },
    required: ['url', 'title'],
    additionalProperties: false,
  },
  outputSchema: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      title: { type: 'string' },
      url: { type: 'string', description: 'The image in the editor.' },
      size: { type: 'string' },
      note: { type: 'string' },
      next: { type: 'string' },
    },
    required: ['id', 'title', 'url', 'size', 'next'],
  },
  documents: [UPLOAD],
  run: async ({ url: given, ...input }, context) => {
    const url = given.trim();

    if (!context.can(CanCreateImage)) {
      throw new OperationRefused(
        'The signed-in person may not upload images. Tell them.'
      );
    }

    if (!/^https:\/\//i.test(url)) {
      throw new OperationRefused(
        'This needs a public link that starts with https://. A file on a computer or from a chat the person uploads in the editor, under Images.'
      );
    }

    const { data } = await context.change<{
      uploadImageFromUrl: {
        id: string;
        title?: string | null;
        width: number;
        height: number;
      };
    }>(UPLOAD, { url, ...input });
    const { id, title, width, height } = data.uploadImageFromUrl;

    return withoutEmpty({
      id: `image:${id}`,
      title: title ?? input.title,
      url: editorLink('image', id, context),
      size: `${width} × ${height}`,
      note:
        !input.source?.trim() &&
        'It has no credit yet: ask the person who made it and whether it may be used.',
      next: `To put it into a text with save_draft, write ![caption](image:${id}) on a line of its own; for teasers send it as \`image\`.`,
    }) as UploadImageOutput;
  },
};
