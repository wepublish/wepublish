import {
  SEO_CHECKLIST_AUTOMATIC_ITEMS,
  SEO_CHECKLIST_ITEMS,
  seoChecklistItemError,
  seoChecklistItemList,
} from './seo-checklist-items';

describe('SEO checklist items', () => {
  it.each(Object.keys(SEO_CHECKLIST_ITEMS))('accepts the item %s', id => {
    expect(seoChecklistItemError(id)).toBeUndefined();
  });

  it('refuses an id that is not on the checklist and names the valid ones', () => {
    expect(seoChecklistItemError('gsc-verified')).toBe(
      `Unknown SEO checklist item "gsc-verified". Use one of: ${Object.keys(SEO_CHECKLIST_ITEMS).join(', ')}.`
    );
  });

  it.each([...SEO_CHECKLIST_AUTOMATIC_ITEMS])(
    'refuses %s, which is checked automatically',
    id => {
      expect(seoChecklistItemError(id)).toBe(
        `The SEO checklist item "${id}" is checked automatically (seoChecklist.checks) and cannot be ticked.`
      );
    }
  );

  it('lists every item with its title', () => {
    expect(seoChecklistItemList()).toContain(
      'gsc-verify (Verify the website in Google Search Console)'
    );
    expect(seoChecklistItemList().split('; ')).toHaveLength(
      Object.keys(SEO_CHECKLIST_ITEMS).length
    );
  });
});
