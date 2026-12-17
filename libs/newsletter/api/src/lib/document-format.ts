import type { Gutter, NewsletterBlock } from '@wepublish/newsletter/email';
import { DEFAULT_GUTTER } from '@wepublish/newsletter/email';

type BlockType = NewsletterBlock['type'];

/** The editor is not allowed to save an issue larger than this many blocks. */
export const MAX_BLOCKS = 500;

const BLOCK_FIELDS: Record<BlockType, string> = {
  heading: 'text (max 300 characters): the issue title or a section title.',
  text: 'paragraphs (list of strings, one per paragraph).',
  rubric: 'name (max 100): a section bar, e.g. "Solar".',
  teaser:
    'variant ("big": with the article image, or "short": without), articleId (id of a published article; headline, lead, image and link are read from the article on every render).',
  image:
    'imageId (id from the media library; optional, left out = no image yet), alt (alt text; optional), href (link on the image; optional), caption (optional).',
  button: 'label (max 200), href (link).',
  panel:
    'a box: title (max 300), paragraphs (list of strings), link ({"label", "href"}; optional), imageId (image on the left; optional).',
  meta: 'left, right (max 100 each; optional): the row under the logo, e.g. "Newsletter" and the date.',
  divider: 'a horizontal line; no fields.',
  footer:
    'title (max 200; optional), lines (list of strings; optional), legal (list of strings; optional, left out = the default notice with the unsubscribe link *|UNSUB|* and the postal address *|LIST:ADDRESSLINE|*). At most one; keep it as the last block. Without the unsubscribe link and the postal address somewhere in the issue, publishing is refused.',
};

export const BLOCK_TYPES = Object.keys(BLOCK_FIELDS) as BlockType[];

export const isBlockType = (type: string): type is BlockType =>
  (BLOCK_TYPES as string[]).includes(type);

const GUTTER_DEFAULTS = (['article', 'intro', 'none'] as Gutter[])
  .map(gutter => ({
    gutter,
    types: BLOCK_TYPES.filter(type => DEFAULT_GUTTER[type] === gutter),
  }))
  .filter(({ types }) => types.length)
  .map(({ gutter, types }) => `"${gutter}" for ${types.join(', ')}`)
  .join('; ');

export const NEWSLETTER_DOCUMENT_FORMAT = [
  'Format: JSON {"preheader": string, "blocks": [block, ...]}.',
  'preheader: the inbox preview line, max 300 characters, not shown in the mail; left out = "".',
  `blocks: at most ${MAX_BLOCKS}, drawn top to bottom. Each block is {"type": ..., plus the fields of its type}; fields not marked optional are required:`,
  ...BLOCK_TYPES.map(type => `- ${type}: ${BLOCK_FIELDS[type]}`),
  'Strings in paragraphs, lines and legal may hold **bold**, [label](link) and Mailchimp merge tags like *|FNAME|*; in paragraphs and lines, "- " at the start of a string makes it a list item.',
  'A link is https://…, http://…, mailto: with an address, or a merge tag like *|UNSUB|*.',
  `Any block may have "gutter", its inset from the column edge: "article" (24 px), "intro" (48 px) or "none" (0 px); left out = ${GUTTER_DEFAULTS}.`,
  'Any block but footer may have "condition": {"kind": "field" (default) or "interest", "field": name, "operator": "is" (default) or "not", "value": compared value}; then only subscribers who match see the block. With kind "field", field is a merge field name like FNAME; with kind "interest", field is a group category title and value a group name (both from newsletterMergeFields). A condition with an empty field or value is dropped.',
].join('\n');
