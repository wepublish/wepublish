import {
  enrichTemplateData,
  renderTemplate,
  withHtmlLineBreaks,
} from '@wepublish/template/api';
import { StandardFontEmbedder, StandardFonts } from 'pdf-lib';
import { countryName } from './letter-recipient';
import {
  LetterAddress,
  LetterAddressPosition,
} from './letter-provider/letter-provider.interface';

export interface LetterTemplateContent {
  htmlContent: string;
  /**
   * Uploaded documents printed after the letter's pages, in this order: a
   * Word document filled in with the letter's data, a pdf as it is.
   */
  attachmentIds?: string[] | null;
}

/**
 * Stationery: a header and a footer printed on every page, each in a band of
 * the given height measured from the sheet edge.
 */
export interface LetterLayoutContent {
  headerHtml: string;
  footerHtml: string;
  headerHeightMm: number;
  footerHeightMm: number;
}

export interface ComposeLetterProps {
  template: LetterTemplateContent;
  data: Record<string, any>;
  recipient: LetterAddress;
  addressPosition: LetterAddressPosition;
  layout?: LetterLayoutContent | null;
}

/**
 * The coordinates pingen reserves on an A4 sheet. The address has to sit inside
 * the address zone, and the franking zone around it has to stay free of
 * anything else, or the letter is rejected on upload. The address zone is
 * inset by 2mm from the franking zone that surrounds it, which is where these
 * two lefts come from: the franking zone starts at 20mm and at 116mm.
 */
const ADDRESS_WINDOW_LEFT_MM = 22;

const ADDRESS_WINDOW_RIGHT_MM = 118;

const ADDRESS_WINDOW_TOP_MM = 60;

const ADDRESS_WINDOW_WIDTH_MM = 85.5;

const ADDRESS_WINDOW_HEIGHT_MM = 25.5;

const FRANKING_ZONE_BOTTOM_MM = 87.5;

const SHEET_PADDING_MM = 20;

/** Where the first line of the body sits on page one, from the sheet top. */
const CONTENT_TOP_MM = FRANKING_ZONE_BOTTOM_MM + 2.5;

/**
 * The tallest band a header or footer may take. The franking zone pingen
 * keeps free around the address window starts well below 40mm for either
 * window position, so a header within that band can never reach into it.
 */
export const LAYOUT_BAND_MAX_MM = 40;

/** Breathing space between a band and the text flowing past it. */
const BAND_GAP_MM = 5;

/**
 * The least distance the flowing text keeps from the top and the bottom edge
 * of every page, with or without stationery. A text running onto a second
 * page would otherwise start at the very edge of the sheet there: the sheet
 * itself has no page margin, the bands and the address window are measured
 * from its edge.
 */
const PAGE_MARGIN_MM = 20;

/** What the text leaves free at an edge: the band and its gap, never less than the page margin. */
const edgeSpace = (bandHeightMm: number) =>
  Math.max(bandHeightMm ? bandHeightMm + BAND_GAP_MM : 0, PAGE_MARGIN_MM);

export function clampBandHeight(heightMm: number): number {
  if (!Number.isFinite(heightMm) || heightMm < 0) {
    return 0;
  }

  return Math.min(heightMm, LAYOUT_BAND_MAX_MM);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const BODY_REGEX = /<body[^>]*>([\s\S]*)<\/body>/i;

/**
 * Templates are authored as a whole html document, like mail templates are. A
 * document cannot be nested inside the print sheet, so only what the author
 * actually wrote is taken over.
 */
export function extractLetterBody(html: string): string {
  const match = BODY_REGEX.exec(html);

  return (match ? match[1] : html).trim();
}

/**
 * How wide a line of the address may get: the window's 85.5mm, less a margin
 * for a renderer whose font runs a little wider than the one measured here.
 */
const ADDRESS_LINE_WIDTH_MM = 82;

const ADDRESS_FONT_SIZE_PT = 11;

/** Pingen (Swiss Post) reads six address lines at most. */
export const ADDRESS_MAX_LINES = 6;

// The sheet is set in Helvetica; the renderers print it in a face of the same
// widths (Gotenberg: Liberation Sans, measured to within 0.3mm on a line).
const addressFont = StandardFontEmbedder.for(
  // pdf-lib's own enum of the same names; the embedder's is not exported.
  StandardFonts.Helvetica as unknown as Parameters<
    typeof StandardFontEmbedder.for
  >[0]
);

const WIDEST_LETTER_PT = addressFont.widthOfTextAtSize(
  'M',
  ADDRESS_FONT_SIZE_PT
);

function letterWidthPt(letter: string): number {
  try {
    return addressFont.widthOfTextAtSize(letter, ADDRESS_FONT_SIZE_PT);
  } catch {
    // Not a letter of the font's own alphabet: count it as a wide one, so a
    // line is broken too early rather than too late.
    return WIDEST_LETTER_PT;
  }
}

function addressWidthMm(text: string): number {
  let width = 0;

  for (const letter of text) {
    width += letterWidthPt(letter);
  }

  return (width * 25.4) / 72;
}

const fitsAddressLine = (text: string) =>
  addressWidthMm(text) <= ADDRESS_LINE_WIDTH_MM;

/**
 * Breaks a text between words into lines the address window holds, two at
 * most; what a second line cannot hold is cut.
 */
function wrapAddressText(text: string | undefined): string[] {
  const lines: string[] = [];
  let line = '';

  for (const word of (text ?? '').split(/\s+/).filter(Boolean)) {
    if (line && fitsAddressLine(`${line} ${word}`)) {
      line = `${line} ${word}`;
      continue;
    }

    if (line) {
      lines.push(line);
    }

    line = '';

    // A word wider than the window is broken where the line is full.
    for (const letter of word) {
      if (line && !fitsAddressLine(line + letter)) {
        lines.push(line);
        line = '';
      }

      line += letter;
    }
  }

  if (line) {
    lines.push(line);
  }

  return lines.slice(0, 2);
}

/**
 * The lines of the address window, in the order the post reads them: who,
 * what says more about them, street, P.O. box, postcode and town, country.
 * An address that would run to more lines than pingen takes gives up what the
 * post needs least: the P.O. box when there is a street to deliver to, then
 * the addition, last line first.
 */
export function formatAddressLines(address: LetterAddress): string[] {
  const street = [address.street, address.number].filter(Boolean).join(' ');
  const name = wrapAddressText(address.name);
  let addition = wrapAddressText(address.addition);
  let pobox = address.pobox?.trim() ?? '';

  const lines = () =>
    [
      ...name,
      ...addition,
      street,
      pobox,
      `${address.zip} ${address.city}`,
      countryName(address.country),
    ].filter(line => line.trim().length > 0);

  if (lines().length > ADDRESS_MAX_LINES && street && pobox) {
    pobox = '';
  }

  while (lines().length > ADDRESS_MAX_LINES && addition.length) {
    addition = addition.slice(0, -1);
  }

  return lines();
}

/**
 * A band of stationery. Fixed, so the print engine repeats it on every page;
 * the flowing text keeps clear of it through the spacers in the table's head
 * and foot, which are repeated per page as well. Those spacers are there
 * without a band too: they are the page margin of every page.
 */
function bandCss(
  className: string,
  edge: 'top' | 'bottom',
  heightMm: number
): string {
  return `
  .${className} {
    position: fixed;
    ${edge}: 0;
    left: 0;
    right: 0;
    height: ${heightMm}mm;
    box-sizing: border-box;
    padding: 0 ${SHEET_PADDING_MM}mm;
    overflow: hidden;
  }`;
}

export function composeLetter({
  template,
  data,
  recipient,
  addressPosition,
  layout,
}: ComposeLetterProps): string {
  const enriched = withHtmlLineBreaks(enrichTemplateData(data));
  const render = (html: string) =>
    extractLetterBody(renderTemplate(html, enriched));
  const body = render(template.htmlContent);

  const windowLeft =
    addressPosition === 'right' ?
      ADDRESS_WINDOW_RIGHT_MM
    : ADDRESS_WINDOW_LEFT_MM;

  const addressLines = formatAddressLines(recipient);
  // Five lines of 11pt fill the zone's height; a sixth only fits smaller.
  const addressType =
    addressLines.length > 5 ?
      { fontSize: 10, lineHeight: 1.15 }
    : { fontSize: 11, lineHeight: 1.25 };

  const headerHeight = layout ? clampBandHeight(layout.headerHeightMm) : 0;
  const footerHeight = layout ? clampBandHeight(layout.footerHeightMm) : 0;
  const headerSpace = edgeSpace(headerHeight);
  const footerSpace = edgeSpace(footerHeight);
  const header = layout && headerHeight ? render(layout.headerHtml) : null;
  const footer = layout && footerHeight ? render(layout.footerHtml) : null;

  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<style>
  @page {
    size: A4;
    margin: 0;
  }
  html, body {
    margin: 0;
    padding: 0;
    font-family: Helvetica, Arial, sans-serif;
    font-size: 11pt;
    line-height: 1.45;
    color: #000;
    background: #fff;
  }
  .sheet {
    position: relative;
    width: 210mm;
    min-height: 297mm;
    box-sizing: border-box;
    padding: 0 ${SHEET_PADDING_MM}mm;
    overflow: clip;
  }
  .flow {
    width: 100%;
    border-collapse: collapse;
  }
  .flow td {
    padding: 0;
    vertical-align: top;
  }${header === null ? '' : bandCss('letter-header', 'top', headerHeight)}${
    footer === null ? '' : bandCss('letter-footer', 'bottom', footerHeight)
  }
  .address-window {
    position: absolute;
    top: ${ADDRESS_WINDOW_TOP_MM}mm;
    left: ${windowLeft}mm;
    width: ${ADDRESS_WINDOW_WIDTH_MM}mm;
    height: ${ADDRESS_WINDOW_HEIGHT_MM}mm;
    overflow: hidden;
    font-size: ${addressType.fontSize}pt;
    line-height: ${addressType.lineHeight};
  }
  .content {
    /* The header spacer already pushes the first page down by its share. */
    padding-top: ${CONTENT_TOP_MM - headerSpace}mm;
    orphans: 2;
    widows: 2;
    overflow-wrap: anywhere;
  }
  .content table,
  .content img,
  .content div {
    max-width: 100% !important;
  }
  .content table:not([width$="%"]):not([style*="%"]) {
    width: auto !important;
  }
  .content img {
    height: auto !important;
  }
  /* Only what the author wrote: the table carrying it has to break. */
  .content h1, .content h2, .content h3, .content h4, .content h5, .content h6 {
    break-after: avoid;
  }
  .content tr, .content img {
    break-inside: avoid;
  }
</style>
</head>
<body>
${header === null ? '' : `<div class="letter-header">${header}</div>\n`}${
    footer === null ? '' : `<div class="letter-footer">${footer}</div>\n`
  }<div class="sheet">
  <div class="address-window">
    ${addressLines.map(line => `<div>${escapeHtml(line)}</div>`).join('\n    ')}
  </div>
  <table class="flow">
    <thead><tr><td style="height: ${headerSpace}mm"></td></tr></thead>
    <tfoot><tr><td style="height: ${footerSpace}mm"></td></tr></tfoot>
    <tbody><tr><td><div class="content">${body}</div></td></tr></tbody>
  </table>
</div>
</body>
</html>`;
}
