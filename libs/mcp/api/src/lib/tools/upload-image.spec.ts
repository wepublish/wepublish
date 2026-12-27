import { fakeContext } from './testing';
import { uploadImage } from './upload-image';

const url = 'https://upload.example.org/rathaus.jpg';
const id = 'clx4k2p1c0000qzrmn831i7r1';

const contextOf = (permissions = ['CAN_CREATE_IMAGE']) =>
  fakeContext(
    {
      UploadImage: {
        uploadImageFromUrl: {
          id,
          title: 'Rathaus',
          width: 1600,
          height: 900,
        },
      },
    },
    { permissions, mayWrite: true }
  );

describe('upload_image', () => {
  it('loads an image into the library and says how to use it', async () => {
    const context = contextOf();
    const result = await uploadImage.run(
      {
        url: ` ${url} `,
        title: 'Rathaus',
        source: 'Anna Muster',
        description: 'Fassade im Winter',
        tags: ['Zürich'],
      },
      context
    );

    expect(context.asked).toEqual([
      {
        name: 'UploadImage',
        variables: {
          url,
          title: 'Rathaus',
          source: 'Anna Muster',
          description: 'Fassade im Winter',
          tags: ['Zürich'],
        },
      },
    ]);
    expect(result).toEqual({
      id: `image:${id}`,
      title: 'Rathaus',
      url: `https://editor.example.ch/images/edit/${id}`,
      size: '1600 × 900',
      next: expect.stringMatching(
        new RegExp(`!\\[caption\\]\\(image:${id}\\).*\`image\``)
      ),
    });
  });

  it('says if nobody is named as the source', async () => {
    const result = await uploadImage.run(
      { url, title: 'Rathaus' },
      contextOf()
    );

    expect(result.note).toMatch(/no credit.*ask the person/i);
  });

  it('needs the permission', async () => {
    const context = contextOf([]);

    await expect(
      uploadImage.run({ url, title: 'Rathaus' }, context)
    ).rejects.toThrow(/may not upload images/);
    expect(context.asked).toEqual([]);
  });

  it.each(['http://example.org/a.jpg', '/home/anna/a.jpg', 'data:image/png;x'])(
    'refuses %s',
    async url => {
      await expect(
        uploadImage.run({ url, title: 'Rathaus' }, contextOf())
      ).rejects.toThrow(/https/);
    }
  );
});
