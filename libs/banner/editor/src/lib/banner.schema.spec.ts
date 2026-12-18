import { formLeafPaths } from '@wepublish/form/core';

import { bannerSchema } from './banner.schema';

describe('bannerSchema', () => {
  it('keeps the markup and the embedded page out of collaboration', () => {
    const shared = formLeafPaths(bannerSchema);

    expect(shared).toContain('title');
    expect(shared).not.toContain('html');
    expect(shared).not.toContain('embedUrl');
  });
});
