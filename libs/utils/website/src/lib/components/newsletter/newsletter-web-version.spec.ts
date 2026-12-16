import { withLinksInNewTabs } from './newsletter-web-version';

const BASE = '<base target="_blank">';

describe('withLinksInNewTabs', () => {
  it('puts the base target first into the head', () => {
    expect(
      withLinksInNewTabs(
        '<!DOCTYPE html><html><head><title>Ausgabe</title></head><body><a href="https://example.com">x</a></body></html>'
      )
    ).toBe(
      `<!DOCTYPE html><html><head>${BASE}<title>Ausgabe</title></head><body><a href="https://example.com">x</a></body></html>`
    );
  });

  it('keeps the attributes and the case of the head tag', () => {
    expect(withLinksInNewTabs('<HTML><HEAD lang="de"></HEAD></HTML>')).toBe(
      `<HTML><HEAD lang="de">${BASE}</HEAD></HTML>`
    );
  });

  // The first base target counts, so the document's own cannot keep links
  // inside the frame.
  it('wins over a base target of the document', () => {
    expect(
      withLinksInNewTabs('<html><head><base target="_self"></head></html>')
    ).toBe(`<html><head>${BASE}<base target="_self"></head></html>`);
  });

  it('does not mistake a header for the head', () => {
    expect(
      withLinksInNewTabs('<html><body><header>Kopf</header></body></html>')
    ).toBe(
      `<html><head>${BASE}</head><body><header>Kopf</header></body></html>`
    );
  });

  it('adds a head to a document without one', () => {
    expect(withLinksInNewTabs('<html lang="de"><body>x</body></html>')).toBe(
      `<html lang="de"><head>${BASE}</head><body>x</body></html>`
    );
  });

  it('puts the base target before a fragment', () => {
    expect(withLinksInNewTabs('<p>Hallo</p>')).toBe(`${BASE}<p>Hallo</p>`);
  });
});
