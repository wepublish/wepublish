export const CONTENT_TYPES = [
  'article',
  'page',
  'event',
  'author',
  'tag',
] as const;

export const SEARCH_TYPES = [...CONTENT_TYPES, 'image'] as const;

export type ContentType = (typeof SEARCH_TYPES)[number];

export type Reference = {
  type?: ContentType;
  id?: string;
  slug?: string;
  name?: string;
};

export type Urls = { editorURL: string; websiteURL?: string };

const NAMES: Record<string, ContentType> = {
  article: 'article',
  artikel: 'article',
  page: 'page',
  seite: 'page',
  event: 'event',
  veranstaltung: 'event',
  author: 'author',
  autor: 'author',
  auteur: 'author',
  tag: 'tag',
  image: 'image',
  bild: 'image',
};

const ID =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?=\D*\d)[a-z0-9]{16,40})$/i;

const MADE_ID =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|c[a-z0-9]{24})$/i;

export const mayBeSlug = (id: string) => !MADE_ID.test(id);

const EDITOR_PATHS: [RegExp, ContentType][] = [
  [
    /^\/(?:articles|pages|events|authors|comments)\/tags\/edit\/([^/]+)$/,
    'tag',
  ],
  [/^\/articles\/edit\/([^/]+)$/, 'article'],
  [/^\/pages\/edit\/([^/]+)$/, 'page'],
  [/^\/events\/edit\/([^/]+)$/, 'event'],
  [/^\/authors\/edit\/([^/]+)$/, 'author'],
  [/^\/images\/edit\/([^/]+)$/, 'image'],
];

const inEditor = (path: string): Reference | undefined => {
  for (const [pattern, type] of EDITOR_PATHS) {
    const id = path.match(pattern)?.[1];

    if (id) {
      return { type, id };
    }
  }

  return undefined;
};

const onWebsite = (path: string, query: URLSearchParams): Reference => {
  const parts = path.split('/').slice(1);
  const [first, second, third] = parts;
  const articleId = query.get('articleId');

  if (articleId && ['a', 'archive'].includes(first)) {
    return { type: 'article', id: articleId };
  }

  if (first === 'a' && second === 'id' && third) {
    return { type: 'article', id: third };
  }

  if (first === 'a' && second === 'tag' && third) {
    return { type: 'tag', name: third };
  }

  if (first === 'a' && second) {
    return { type: 'article', slug: second };
  }

  if (first === 'author' && second) {
    return { type: 'author', slug: second };
  }

  if (first === 'event' && second) {
    return { type: 'event', id: second };
  }

  if (first === 'id' && second) {
    return { type: 'page', id: second };
  }

  return { type: 'page', slug: parts.join('/') };
};

const ofLink = (text: string, { editorURL, websiteURL }: Urls) => {
  const isPath = text.startsWith('/');
  const url = URL.parse(text, isPath ? editorURL : undefined);

  if (!url || !/^https?:$/.test(url.protocol)) {
    return undefined;
  }

  let path: string;

  try {
    path = decodeURIComponent(url.pathname).replace(/\/+$/, '');
  } catch {
    return undefined;
  }

  const editor = new URL(editorURL);
  const isEditor = url.host === editor.host;
  const isWebsite =
    isPath ||
    (websiteURL ? url.host === URL.parse(websiteURL)?.host : !isEditor);

  return (
    (isEditor ? inEditor(path) : undefined) ??
    (isWebsite ? onWebsite(path, url.searchParams) : undefined)
  );
};

export function referenceOf(text: string, urls: Urls): Reference | undefined {
  const value = text.trim();

  if (/^(https?:\/\/|\/)/i.test(value)) {
    return ofLink(value, urls);
  }

  const [, kind, rest] = value.match(/^(?:(\p{L}+)\s*:\s*)?(.+)$/u) ?? [];
  const type = kind && NAMES[kind.toLowerCase()];

  if (!rest || (kind && !type)) {
    return undefined;
  }

  return {
    ...(type && { type }),
    ...(ID.test(rest) ? { id: rest }
    : type === 'tag' ? { name: rest }
    : { slug: rest }),
  };
}

const EDITOR_FOLDERS: Record<Exclude<ContentType, 'tag'>, string> = {
  article: 'articles',
  page: 'pages',
  event: 'events',
  author: 'authors',
  image: 'images',
};

export const editorLink = (
  type: Exclude<ContentType, 'tag'>,
  id: string,
  { editorURL }: Urls
) => `${editorURL}/${EDITOR_FOLDERS[type]}/edit/${id}`;

export const websiteLink = (
  url: string | null | undefined,
  { websiteURL }: Urls
) => (url && websiteURL ? URL.parse(url, websiteURL)?.href : url) || undefined;

export const markdownLink = (title: string, url: string | undefined) => {
  const text = title.replace(/\s+/g, ' ').replace(/[[\]\\]/g, '\\$&');

  return url && /^https?:/i.test(url) ?
      `[${text}](${url.replace(/\(/g, '%28').replace(/\)/g, '%29')})`
    : text;
};
