#!/usr/bin/env node
/**
 * Route diff for a tenant mid-migration: the old Next build against the new
 * TanStack Start build, both running locally against the same API.
 *
 * `tanstack-route-parity.mjs` asserts what gruppetto's TanStack server should
 * answer. This one asserts nothing — it replays the same URLs against both
 * servers and reports every difference in HTTP behaviour: status, redirect
 * target, content type, cache policy, the app's other headers, and for HTML
 * the head metadata, visible text, images and internal links.
 *
 *   # terminal 1: the Next build         terminal 2: the TanStack build
 *   PORT=4301 pnpm nx serve <app> ...     API_URL=... PORT=4401 node dist/apps/<app>/.output/server/index.mjs
 *
 *   node tools/tanstack-route-diff.mjs <app> --next http://localhost:4301 --tanstack http://localhost:4401 \
 *     [--paths <file>] [--allow <regex>]... [--json <out>]
 *   node tools/tanstack-route-diff.mjs --self-test
 *
 * URLs: "/" + every page in e2e/visual/urls/<app>.json + the system list below
 * + one path per line from --paths (the tenant's redirect sources). Each
 * --allow is a regex tested against "<path> <field>", e.g.
 * --allow "^/api/health cache-control". Exits 1 if any DIFF survives.
 * Spell --next/--tanstack as the servers echo themselves in Location: an
 * absolute Location only collapses to pathname+search on its own exact origin.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const SYSTEM_PATHS = [
  '/a',
  '/a?page=2',
  '/author',
  '/event',
  '/login',
  '/signup',
  '/search?q=test',
  '/mitmachen',
  '/profile',
  '/profile/subscription',
  '/profile/subscription/deactivated',
  '/sitemap.xml',
  '/api/sitemap',
  '/rss.xml',
  '/atom.xml',
  '/feed.json',
  '/api/rss-feed',
  '/api/atom-feed',
  '/api/json-feed',
  '/llms.txt',
  '/api/llms',
  '/api/health',
  '/robots.txt',
  '/favicon.ico',
  '/this-page-does-not-exist',
  '/deep/unknown/path',
  '/a/nope-not-a-slug',
  '/author/nope',
  '/a/tag/nope',
  '/event/nope',
  '/id/nope',
  '/a/id/nope',
];

export const IGNORED_HEADERS = [
  // compared as fields of their own
  /^(location|content-type|cache-control)$/,
  // transport and body bytes, not the app
  /^(date|etag|content-length|content-encoding|last-modified|accept-ranges|connection|keep-alive|transfer-encoding)$/,
  // Next's own signatures; `refresh` rides along on every next.config redirect, `link` preloads hashed assets
  /^(x-powered-by|x-nextjs-.*|x-middleware-.*|vary|refresh|link)$/,
  // the runtime and the CDN/router in front of production (sticky-session cookie included)
  /^(server|set-cookie|age|cf-.*|speculation-rules|alt-svc|nel|report-to|server-timing)$/,
];

const ERROR_TEXT = /Application error|Internal Server Error|Something went wrong/;

const mimeOf = contentType => (contentType ?? '').split(';')[0].trim().toLowerCase();

const originOf = href => {
  try {
    return new URL(href).origin;
  } catch {
    return undefined;
  }
};

const parseJson = body => {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
};

/** Same-origin URLs become pathname+search; anything else stays absolute. */
export const normaliseUrl = (href, base, origins = []) => {
  let url;
  try {
    url = new URL(href, base);
  } catch {
    return undefined;
  }
  const own = [new URL(base).origin, ...origins];
  return own.includes(url.origin) ? url.pathname + url.search : url.href;
};

export const normaliseHeaders = headers => {
  const out = {};
  for (const [name, value] of new Headers(headers)) {
    if (!IGNORED_HEADERS.some(p => p.test(name))) out[name] = value;
  }
  return out;
};

const tags = (html, tag) =>
  [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'gi'))].map(([, attrs]) =>
    Object.fromEntries(
      [...attrs.matchAll(/([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)].map(
        ([, k, a, b, c]) => [k.toLowerCase(), a ?? b ?? c]
      )
    )
  );

const stripCode = html => html.replace(/<(style|script|noscript)[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<!--[\s\S]*?-->/g, ' ');

export const visibleText = html =>
  stripCode(html.slice(Math.max(0, html.indexOf('<body'))))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const htmlFacts = (raw, base) => {
  const html = stripCode(raw);
  const links = tags(html, 'link');
  const canonical = links.find(l => l.rel === 'canonical')?.href;
  const origins = [canonical && originOf(canonical)].filter(Boolean);
  const text = visibleText(raw);
  const internal = href => {
    const path = normaliseUrl(href, base, origins);
    // Cloudflare injects a per-request /cdn-cgi/ honeypot link in front of production
    return path?.startsWith('/') && !path.startsWith('/cdn-cgi/') ? path.replace(/#.*$/, '') : undefined;
  };
  return {
    lang: tags(html, 'html')[0]?.lang,
    title: /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1].replace(/\s+/g, ' ').trim(),
    canonical: canonical && normaliseUrl(canonical, base),
    description: tags(html, 'meta').find(m => m.name === 'description')?.content,
    alternates: [...new Set(links.filter(l => l.rel === 'alternate').map(l => normaliseUrl(l.href, base, origins)))].sort(),
    textLength: text.length,
    images: tags(html, 'img').length,
    links: [...new Set(tags(html, 'a').map(a => a.href && internal(a.href)).filter(Boolean))].sort(),
    error: ERROR_TEXT.exec(text)?.[0],
  };
};

export const feedFacts = (body, mime) => {
  if (mime.includes('json')) {
    const items = parseJson(body)?.items;
    return Array.isArray(items) ? { items: items.length, first: items[0]?.url ?? items[0]?.id } : undefined;
  }
  if (!mime.includes('xml')) return undefined;
  const entries = body.match(/<(item|entry|url)[\s>]/g) ?? [];
  const first = /<(item|entry|url)[\s>]([\s\S]*?)<\/\1>/.exec(body)?.[2] ?? '';
  return {
    items: entries.length,
    first: (/<link[^>]*\bhref="([^"]+)"/.exec(first) ?? /<(?:link|loc)>\s*([^<]+?)\s*<\/(?:link|loc)>/.exec(first))?.[1],
  };
};

/** Everything compared for one response, as plain data. */
export const responseFacts = ({ status, headers, body = '' }, base) => {
  const all = new Headers(headers);
  const mime = mimeOf(all.get('content-type'));
  const location = all.get('location');
  return {
    status,
    location: location ? normaliseUrl(location, base) : undefined,
    'content-type': mime || undefined,
    'cache-control': all.get('cache-control') ?? undefined,
    headers: normaliseHeaders(all),
    html: status === 200 && mime === 'text/html' ? htmlFacts(body, base) : undefined,
    feed: feedFacts(body, mime),
  };
};

export const diffFacts = (next, tanstack) => {
  const diffs = [];
  const cmp = (field, a, b) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push({ field, next: a, tanstack: b });
  };
  for (const field of ['status', 'location', 'content-type', 'cache-control']) cmp(field, next[field], tanstack[field]);
  for (const [name, value] of Object.entries(next.headers)) cmp(`header ${name}`, value, tanstack.headers[name]);
  if (next.html && tanstack.html) {
    const a = next.html;
    const b = tanstack.html;
    for (const field of ['lang', 'title', 'canonical', 'description', 'alternates']) cmp(field, a[field], b[field]);
    if (Math.abs(a.textLength - b.textLength) > a.textLength * 0.1) cmp('text-length', a.textLength, b.textLength);
    if (Math.abs(a.images - b.images) > 2) cmp('images', a.images, b.images);
    const missing = a.links.filter(l => !b.links.includes(l));
    const extra = b.links.filter(l => !a.links.includes(l));
    if (missing.length) diffs.push({ field: 'links missing', next: missing });
    if (extra.length) diffs.push({ field: 'links extra', tanstack: extra });
    if (a.error || b.error) diffs.push({ field: 'error-text', next: a.error, tanstack: b.error });
  }
  if (next.feed && tanstack.feed) {
    cmp('items', next.feed.items, tanstack.feed.items);
    cmp('first-item', next.feed.first, tanstack.feed.first);
  }
  return diffs;
};

export const isAllowed = (path, field, allow) => allow.some(re => re.test(`${path} ${field}`));

export const urlList = (app, root, pathsFile) => {
  const urls = join(root, 'e2e/visual/urls', `${app}.json`);
  if (!existsSync(urls)) {
    throw new Error(`${urls} is missing — record it with: pnpm tsx e2e/visual/discover.ts ${app} --environment production`);
  }
  const extra = pathsFile
    ? readFileSync(pathsFile, 'utf8')
        .split('\n')
        .map(l => l.trim())
        .filter(l => l && !l.startsWith('#'))
    : [];
  return [...new Set(['/', ...JSON.parse(readFileSync(urls, 'utf8')).pages.map(p => p.path), ...SYSTEM_PATHS, ...extra])];
};

const fetchFacts = async (base, path) => {
  try {
    const res = await fetch(base + path, { redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    const body = /html|xml|json/.test(mimeOf(res.headers.get('content-type'))) ? await res.text() : '';
    return responseFacts({ status: res.status, headers: res.headers, body }, base);
  } catch (e) {
    // undici says "fetch failed" and hides ECONNREFUSED in `cause`
    throw new Error(`${base}${path}: ${e.cause?.code ?? e.cause?.message ?? e.message}`);
  }
};

const show = v => (v === undefined ? '(missing)' : JSON.stringify(v));
const formatDiff = d =>
  [`${d.field}:`, 'next' in d && `next=${show(d.next)}`, 'tanstack' in d && `tanstack=${show(d.tanstack)}`].filter(Boolean).join(' ');

const selfTest = () => {
  const base = 'http://localhost:4301';
  const page = (title, extra = '') => `<!doctype html><html lang="de"><head><!-- <title>Nope</title><a href="/ghost">G</a><img src="3.png"> --><title> ${title} </title>
    <link href="https://tsri.ch/a/x" rel="canonical"><meta content="Desc" name="description">
    <link rel="alternate" type="application/rss+xml" href="https://tsri.ch/api/rss-feed">
    <link rel='alternate' href='/feed.json'></head>
    <body><script>var x = "<a href='/not-a-link'>"</script><style>a{}</style>
    <nav><a href="/a">A</a><a href="https://tsri.ch/author#x">Author</a><a href="https://other.ch/">Ext</a>
    <a href="mailto:x@y.ch">Mail</a><a href=/a>A again</a><a href="/cdn-cgi/content?id=x">CF</a></nav>
    <img src="1.png"><img src="2.png"> Hello   world ${extra}</body></html>`;

  const facts = responseFacts(
    {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=59, s-maxage=59, stale-if-error=86400',
        'X-Nextjs-Cache': 'HIT',
        Date: 'now',
        'Set-Cookie': 'sticky=1',
        'cdn-cache-control': 'public',
      },
      body: page('Title'),
    },
    base
  );
  assert.deepEqual(facts.headers, { 'cdn-cache-control': 'public' });
  assert.equal(facts['content-type'], 'text/html');
  assert.equal(facts.feed, undefined);
  assert.deepEqual(facts.html, {
    lang: 'de',
    title: 'Title',
    canonical: 'https://tsri.ch/a/x',
    description: 'Desc',
    alternates: ['/api/rss-feed', '/feed.json'],
    textLength: 'A Author Ext Mail A again CF Hello world'.length,
    images: 2,
    links: ['/a', '/author'],
    error: undefined,
  });

  const redirect = responseFacts({ status: 308, headers: { Location: `${base}/profile?x=1`, Refresh: '0;url=/profile' } }, base);
  assert.deepEqual(redirect, { status: 308, location: '/profile?x=1', 'content-type': undefined, 'cache-control': undefined, headers: {}, html: undefined, feed: undefined });
  assert.equal(responseFacts({ status: 301, headers: { location: 'https://elsewhere.ch/x' } }, base).location, 'https://elsewhere.ch/x');

  assert.deepEqual(feedFacts('<rss><channel><item><title>t</title><link>https://t.ch/1</link></item><item><link>https://t.ch/2</link></item></channel></rss>', 'application/xml'), { items: 2, first: 'https://t.ch/1' });
  assert.deepEqual(feedFacts('<feed><entry><link href="https://t.ch/1" rel="alternate"/></entry></feed>', 'application/atom+xml'), { items: 1, first: 'https://t.ch/1' });
  assert.deepEqual(feedFacts('<urlset><url><loc>https://t.ch/</loc></url><url><loc>https://t.ch/a</loc></url><url><loc>https://t.ch/b</loc></url></urlset>', 'application/xml'), { items: 3, first: 'https://t.ch/' });
  assert.deepEqual(feedFacts('{"items":[{"id":"1","url":"https://t.ch/1"},{"id":"2"}]}', 'application/feed+json'), { items: 2, first: 'https://t.ch/1' });
  assert.equal(feedFacts('{"status":"ok"}', 'application/json'), undefined);
  assert.equal(feedFacts('not json', 'application/json'), undefined);
  assert.equal(feedFacts('# llms', 'text/markdown'), undefined);

  assert.deepEqual(diffFacts(facts, facts), []);

  const changed = responseFacts(
    {
      status: 200,
      headers: { 'content-type': 'text/html', 'cache-control': 'no-store' },
      body: page('Other', '<a href="/new">New</a><img><img><img> Something went wrong'),
    },
    'http://localhost:4401'
  ).html;
  const diffs = diffFacts(facts, { ...facts, status: 404, html: { ...changed, links: changed.links.filter(l => l !== '/author') } });
  assert.deepEqual(
    diffs.map(d => d.field),
    ['status', 'title', 'text-length', 'images', 'links missing', 'links extra', 'error-text']
  );
  assert.deepEqual(diffs.find(d => d.field === 'links missing'), { field: 'links missing', next: ['/author'] });
  assert.deepEqual(diffs.find(d => d.field === 'links extra'), { field: 'links extra', tanstack: ['/new'] });
  assert.deepEqual(diffs.find(d => d.field === 'error-text'), { field: 'error-text', next: undefined, tanstack: 'Something went wrong' });

  const headerDiffs = diffFacts(facts, { ...facts, 'cache-control': 'no-store', headers: {} });
  assert.deepEqual(headerDiffs, [
    { field: 'cache-control', next: 'public, max-age=59, s-maxage=59, stale-if-error=86400', tanstack: 'no-store' },
    { field: 'header cdn-cache-control', next: 'public', tanstack: undefined },
  ]);

  const within = { ...facts, html: { ...facts.html, textLength: Math.floor(facts.html.textLength * 1.09), images: facts.html.images + 2 } };
  assert.deepEqual(diffFacts(facts, within), []);

  assert.deepEqual(diffFacts({ ...facts, feed: { items: 3, first: 'a' } }, { ...facts, feed: { items: 2, first: 'b' } }).map(d => d.field), ['items', 'first-item']);

  assert.equal(isAllowed('/api/health', 'cache-control', [/^\/api\/health cache-control/]), true);
  assert.equal(isAllowed('/api/health', 'status', [/^\/api\/health cache-control/]), false);
  assert.equal(formatDiff({ field: 'header x', next: 'a', tanstack: undefined }), 'header x: next="a" tanstack=(missing)');
  assert.equal(formatDiff({ field: 'links missing', next: ['/a'] }), 'links missing: next=["/a"]');
  console.log('self-test ok');
};

const main = async () => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      next: { type: 'string' },
      tanstack: { type: 'string' },
      paths: { type: 'string' },
      allow: { type: 'string', multiple: true, default: [] },
      json: { type: 'string' },
      'self-test': { type: 'boolean' },
    },
  });
  if (values['self-test']) return selfTest();

  const [app] = positionals;
  if (!app || !values.next || !values.tanstack) {
    console.error('usage: node tools/tanstack-route-diff.mjs <app> --next <url> --tanstack <url> [--paths <file>] [--allow <regex>]... [--json <out>]');
    process.exit(2);
  }
  const bases = { next: values.next.replace(/\/+$/, ''), tanstack: values.tanstack.replace(/\/+$/, '') };
  const allow = values.allow.map(re => new RegExp(re));
  const paths = urlList(app, fileURLToPath(new URL('..', import.meta.url)), values.paths);
  const results = new Array(paths.length);
  let i = 0;

  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let n; (n = i++) < paths.length; ) {
        const path = paths[n];
        let side = 'next';
        try {
          const next = await fetchFacts(bases.next, path);
          side = 'tanstack';
          const tanstack = await fetchFacts(bases.tanstack, path);
          const diffs = diffFacts(next, tanstack);
          results[n] = {
            path,
            next,
            tanstack,
            diffs: diffs.filter(d => !isAllowed(path, d.field, allow)),
            allowed: diffs.filter(d => isAllowed(path, d.field, allow)),
          };
        } catch (e) {
          results[n] = { path, diffs: [{ field: 'fetch', [side]: e.message }], allowed: [] };
        }
      }
    })
  );

  let failed = 0;
  for (const { path, diffs, allowed } of results) {
    const note = allowed.length ? `  allowed: ${allowed.map(d => d.field).join(', ')}` : '';
    if (diffs.length) {
      failed++;
      console.log(`DIFF ${path}${note}\n       ${diffs.map(formatDiff).join('\n       ')}`);
    } else {
      console.log(`OK   ${path}${note}`);
    }
  }
  console.log(`\n${results.length - failed}/${results.length} paths identical, ${failed} with differences`);
  if (values.json) writeFileSync(values.json, `${JSON.stringify({ app, ...bases, results }, null, 2)}\n`);
  process.exit(failed ? 1 : 0);
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
