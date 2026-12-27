import { Route as GiftCodesRoute } from '../routes/profile/gift-codes';

type Head = () => { meta?: Array<{ title?: string }> } | undefined;

describe('/profile/gift-codes title', () => {
  it("is _app.tsx's default, as on Next", () => {
    expect((GiftCodesRoute.options.head as Head | undefined)?.()).toMatchObject(
      {
        meta: [{ title: 'OnlineReports' }],
      }
    );
  });
});
