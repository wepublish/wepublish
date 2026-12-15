import { formLeafPaths } from '@wepublish/form/core';

import { analyticsSettingSchema } from './analyticsIntegration.schema';

describe('analyticsSettingSchema', () => {
  it('keeps the uploaded credentials and the api key out of the shared draft', () => {
    expect(formLeafPaths(analyticsSettingSchema)).toEqual([
      'hotAndTrending',
      'articlePrefix',
      'property',
      'url',
    ]);
  });
});
