import {
  SEO_CHECKLIST_AUTOMATIC_ITEMS,
  SEO_CHECKLIST_ITEMS,
} from '@wepublish/utils';

import { SEO_CHECKLIST } from './seoChecklist';

const entries = SEO_CHECKLIST.flatMap(section => section.items);

describe('SEO_CHECKLIST', () => {
  it('shows a checkbox for exactly the items the API lets you tick', () => {
    expect(
      entries.filter(entry => !entry.check && !entry.info).map(({ id }) => id)
    ).toEqual(Object.keys(SEO_CHECKLIST_ITEMS));
  });

  it('checks exactly the automatic items itself', () => {
    expect(entries.filter(entry => entry.check).map(({ id }) => id)).toEqual([
      ...SEO_CHECKLIST_AUTOMATIC_ITEMS,
    ]);
  });
});
