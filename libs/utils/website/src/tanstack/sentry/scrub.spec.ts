import {
  scrubBreadcrumb,
  scrubEvent,
  scrubLoginSecrets,
  scrubRecordingEvent,
  scrubSpan,
} from './scrub';

const GRANT = 'eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiJ1In0.c2lnbmF0dXJl';

describe('scrubbing login secrets before they reach Sentry', () => {
  it.each([
    [`/login/jwt/${GRANT}`, '/login/jwt/[redacted]'],
    [
      `https://editor.medium.ch/login/jwt/${GRANT}?x=1`,
      'https://editor.medium.ch/login/jwt/[redacted]?x=1',
    ],
    [
      'https://editor.medium.ch/login/wepublish#code=the-code&state=s',
      'https://editor.medium.ch/login/wepublish',
    ],
    [`login/jwt/${GRANT}`, 'login/jwt/[redacted]'],
    [`/editor/Login/JWT/${GRANT}`, '/editor/Login/JWT/[redacted]'],
    ['/editor/login/wepublish#code=c', '/editor/login/wepublish'],
    ['/articles/edit/123', '/articles/edit/123'],
    ['/a/login/jwt-explained', '/a/login/jwt-explained'],
  ])('turns %s into %s', (value, scrubbed) => {
    expect(scrubLoginSecrets(value)).toBe(scrubbed);
  });

  it('scrubs the transaction name and the request url of an event', () => {
    expect(
      scrubEvent({
        transaction: `/login/jwt/${GRANT}`,
        request: { url: `https://editor.medium.ch/login/jwt/${GRANT}` },
      })
    ).toEqual({
      transaction: '/login/jwt/[redacted]',
      request: { url: 'https://editor.medium.ch/login/jwt/[redacted]' },
    });
  });

  it('scrubs navigation breadcrumbs', () => {
    expect(
      scrubBreadcrumb({
        category: 'navigation',
        data: { from: `/login/jwt/${GRANT}`, to: '/' },
      })
    ).toEqual({
      category: 'navigation',
      data: { from: '/login/jwt/[redacted]', to: '/' },
    });
  });

  it('scrubs the address a replay records', () => {
    expect(
      scrubRecordingEvent({
        type: 4,
        data: { href: `https://editor.medium.ch/login/jwt/${GRANT}` },
      })
    ).toEqual({
      type: 4,
      data: { href: 'https://editor.medium.ch/login/jwt/[redacted]' },
    });
  });

  it('scrubs the name and every attribute of a streamed span', () => {
    expect(
      scrubSpan({
        name: `/editor/login/jwt/${GRANT}`,
        attributes: {
          'url.full': `https://site.ch/editor/login/jwt/${GRANT}`,
          'url.path': `/editor/login/jwt/${GRANT}`,
          'params._splat': `login/jwt/${GRANT}`,
          'url.path.parameter.*': `login/jwt/${GRANT}`,
          'sentry.op': 'pageload',
          'sentry.sdk.integrations': ['BrowserTracing'],
          'http.response.status_code': 200,
        },
      })
    ).toEqual({
      name: '/editor/login/jwt/[redacted]',
      attributes: {
        'url.full': 'https://site.ch/editor/login/jwt/[redacted]',
        'url.path': '/editor/login/jwt/[redacted]',
        'params._splat': 'login/jwt/[redacted]',
        'url.path.parameter.*': 'login/jwt/[redacted]',
        'sentry.op': 'pageload',
        'sentry.sdk.integrations': ['BrowserTracing'],
        'http.response.status_code': 200,
      },
    });
  });
});
