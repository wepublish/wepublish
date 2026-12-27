import { serializeJsonLd } from './json-ld';

describe('serializeJsonLd', () => {
  it.each([
    '</script><img src=x onerror=alert(1)>',
    '<!--<script>',
    'Müller & Söhne',
    'line\u2028and paragraph\u2029separator',
  ])('escapes %j and parses back to the same object', headline => {
    const schema = { '@type': 'NewsArticle', headline };
    const json = serializeJsonLd(schema);

    expect(json).not.toMatch(/[<>&\u2028\u2029]/);
    expect(JSON.parse(json)).toEqual(schema);
  });
});
