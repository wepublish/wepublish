/**
 * The compile step of the prepare job (§6.4, §6.6): what turns the rendered
 * issue into the snapshot every mail of the send is filled from.
 *
 * Every `<a href>` is sorted once, here:
 * - `mailto:`, `tel:`, a fragment, and any href carrying a merge tag (a system
 *   link or a personal one, which must not pass through redirect logs) stay as
 *   they are. A merge tag is checked when it is filled (`renderMerge`);
 * - an absolute http(s) link, or a protocol-relative one made https, becomes a
 *   `NewsletterLink` row and its href `*|WEP:LINK:<position>|*`. Per mail that
 *   is the tracking URL, or the stored URL when clicks are not tracked;
 * - anything else refuses the send, naming the link.
 *
 * UTM parameters go onto stored links to the medium's own website only, and
 * never onto a link that brings its own.
 */
import { convert } from 'html-to-text';
import { decodeEntities } from '@wepublish/newsletter/email';

export interface CompileOptions {
  /** `WEBSITE_URL`: its host decides which links get UTM parameters. */
  websiteUrl: string;
  /** null: no UTM parameters. */
  utmCampaign: string | null;
  trackOpens: boolean;
  trackClicks: boolean;
}

export interface CompiledLink {
  position: number;
  url: string;
  label: string | null;
}

const ANCHOR = /<a\b([^>]*)>/gi;
const HREF = /(\shref\s*=\s*)(?:"([^"]*)"|'([^']*)')/i;

const textOf = (inner: string) => {
  const text = decodeEntities(inner.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

  if (text) {
    return text;
  }

  const alt = /<img\b[^>]*\salt\s*=\s*"([^"]*)"/i.exec(inner)?.[1];

  return alt ? decodeEntities(alt).trim() || null : null;
};

function withUtm(
  url: URL,
  websiteHost: string | undefined,
  utmCampaign: string | null
) {
  const ownUtm = [...url.searchParams.keys()].some(key =>
    key.toLowerCase().startsWith('utm_')
  );

  if (!utmCampaign || ownUtm || url.hostname !== websiteHost) {
    return url.href;
  }

  const utm = `utm_source=newsletter&utm_medium=email&utm_campaign=${encodeURIComponent(utmCampaign)}`;
  url.search = url.search ? `${url.search}&${utm}` : `?${utm}`;

  return url.href;
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
};

export function compileCampaignHtml(
  html: string,
  options: CompileOptions
): { html: string; links: CompiledLink[]; problems: string[] } {
  const links: CompiledLink[] = [];
  const problems: string[] = [];
  const websiteHost = hostOf(options.websiteUrl);

  let compiled = html.replace(
    ANCHOR,
    (tag: string, attributes: string, offset: number) => {
      const href = HREF.exec(attributes);

      if (!href) {
        return tag;
      }

      const raw = href[2] ?? href[3];
      const value = decodeEntities(raw).trim();

      if (
        value.includes('*|') ||
        value.startsWith('#') ||
        /^(mailto|tel):/i.test(value)
      ) {
        return tag;
      }

      const absolute = value.startsWith('//') ? `https:${value}` : value;
      let url: URL | undefined;

      try {
        url = new URL(absolute);
      } catch {
        url = undefined;
      }

      if (!url || !/^https?:$/.test(url.protocol) || !url.hostname) {
        problems.push(`Link "${value}" ist keine vollständige Adresse`);
        return tag;
      }

      const end = html.indexOf('</a>', offset + tag.length);
      const position = links.length + 1;

      links.push({
        position,
        url: withUtm(url, websiteHost, options.utmCampaign),
        label: end === -1 ? null : textOf(html.slice(offset + tag.length, end)),
      });

      const quote = href[2] !== undefined ? '"' : "'";

      return tag.replace(
        href[0],
        `${href[1]}${quote}*|WEP:LINK:${position}|*${quote}`
      );
    }
  );

  if (options.trackClicks) {
    // The honeypot: a link no human can follow (§6.7). It stands right after
    // `<body>`, where a scanner reading the links in order meets it first.
    const body = /<body\b[^>]*>/i.exec(compiled);
    const at = body ? body.index + body[0].length : 0;
    compiled = `${compiled.slice(0, at)}*|WEP:HONEYPOT|*${compiled.slice(at)}`;
  }

  if (options.trackOpens) {
    const at = compiled.toLowerCase().lastIndexOf('</body>');
    const end = at === -1 ? compiled.length : at;
    compiled = `${compiled.slice(0, end)}*|WEP:OPEN|*${compiled.slice(end)}`;
  }

  return { html: compiled, links, problems };
}

const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map(selector => ({
  selector,
  format: 'heading',
  options: { uppercase: false },
}));

/**
 * The text part as a template: the compiled HTML converted to text, its
 * entities decoded, its merge tags left for `renderMerge` to fill in the
 * plain-text context (§6.2). Nothing wraps, so no tag is ever split.
 */
export function plainTemplate(html: string): string {
  return convert(html, {
    wordwrap: false,
    selectors: [
      {
        selector: 'a',
        options: { hideLinkHrefIfSameAsText: true, linkBrackets: ['[', ']'] },
      },
      { selector: 'img', format: 'skip' },
      { selector: '[data-skip-in-text=true]', format: 'skip' },
      ...HEADINGS,
    ],
  })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
