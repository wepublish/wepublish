export const SEO_CHECKLIST_ITEMS = {
  'gsc-verify': 'Verify the website in Google Search Console',
  'gsc-sitemap': 'Submit the sitemap in Google Search Console',
  'gsc-pages':
    'Check the indexing report (Pages) in Google Search Console regularly',
  'gsc-performance':
    'Learn from the search queries in the Performance report of Google Search Console',
  'gsc-inspect':
    'Request indexing of important articles with URL inspection in Google Search Console',
  'seo-titles': 'Write specific SEO titles',
  'meta-descriptions': 'Write meta descriptions',
  structure:
    'Structure longer texts with a lead, subheadings and short paragraphs',
  'internal-links': 'Link related articles',
  'stable-slugs': 'Keep slugs short and do not change them after publishing',
  'author-pages': 'Maintain author pages with name, image and bio',
  'share-images': 'Set a share image for every article',
  'image-descriptions': 'Describe images (used as alternative text)',
  'social-texts': 'Use separate social media titles and descriptions',
  'preview-before-publishing': 'Check the previews before publishing',
} as const;

export const SEO_CHECKLIST_AUTOMATIC_ITEMS = [
  'sitemap',
  'news-sitemap',
  'feeds',
  'publication-profile',
] as const;

export type SeoChecklistItemId = keyof typeof SEO_CHECKLIST_ITEMS;

export type SeoChecklistAutomaticItemId =
  (typeof SEO_CHECKLIST_AUTOMATIC_ITEMS)[number];

export const seoChecklistItemError = (itemId: string): string | undefined => {
  if (Object.hasOwn(SEO_CHECKLIST_ITEMS, itemId)) {
    return undefined;
  }

  if ((SEO_CHECKLIST_AUTOMATIC_ITEMS as readonly string[]).includes(itemId)) {
    return `The SEO checklist item "${itemId}" is checked automatically (seoChecklist.checks) and cannot be ticked.`;
  }

  return `Unknown SEO checklist item "${itemId}". Use one of: ${Object.keys(SEO_CHECKLIST_ITEMS).join(', ')}.`;
};

export const seoChecklistItemList = () =>
  Object.entries(SEO_CHECKLIST_ITEMS)
    .map(([id, title]) => `${id} (${title})`)
    .join('; ');
