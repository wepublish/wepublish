// `^` too: a route param holds the splat without its leading slash.
const SECRET_PATH = /((?:^|\/)login\/jwt\/)[^/?#\s]+/gi;
const WEPUBLISH_LOGIN_FRAGMENT = /(\/login\/wepublish)#[^\s]*/gi;

export function scrubLoginSecrets(value: string): string {
  return value
    .replace(SECRET_PATH, '$1[redacted]')
    .replace(WEPUBLISH_LOGIN_FRAGMENT, '$1');
}

const scrubbed = <T>(value: T): T =>
  typeof value === 'string' ? (scrubLoginSecrets(value) as T) : value;

export function scrubEvent<
  T extends { transaction?: string; request?: { url?: string } },
>(event: T): T {
  if (event.transaction) {
    event.transaction = scrubbed(event.transaction);
  }

  if (event.request?.url) {
    event.request.url = scrubbed(event.request.url);
  }

  return event;
}

export function scrubBreadcrumb<T extends { data?: Record<string, unknown> }>(
  breadcrumb: T
): T {
  for (const key of ['from', 'to', 'url']) {
    if (breadcrumb.data && key in breadcrumb.data) {
      breadcrumb.data[key] = scrubbed(breadcrumb.data[key]);
    }
  }

  return breadcrumb;
}

export function scrubRecordingEvent<
  T extends { data?: Record<string, unknown> | unknown },
>(event: T): T {
  const data = event.data as Record<string, unknown> | undefined;

  if (data && typeof data === 'object' && typeof data['href'] === 'string') {
    data['href'] = scrubLoginSecrets(data['href']);
  }

  return event;
}

export function scrubSpan<
  T extends { name: string; attributes?: Record<string, unknown> },
>(span: T): T {
  const attributes: Record<string, unknown> = span.attributes ?? {};

  span.name = scrubbed(span.name);

  for (const [key, value] of Object.entries(attributes)) {
    attributes[key] = scrubbed(value);
  }

  return span;
}
