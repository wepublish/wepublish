import { trailingSlashRedirect } from './trailing-slash';

const at = (path: string) => new URL(`http://localhost:4403${path}`);

describe('trailingSlashRedirect', () => {
  it('drops the trailing slash and keeps the query', () => {
    expect(trailingSlashRedirect(at('/a/'))).toBe('/a');
    expect(trailingSlashRedirect(at('/mitmachen/?jwt=abc'))).toBe(
      '/mitmachen?jwt=abc'
    );
    expect(
      trailingSlashRedirect(at('/profile/subscription/deactivated/'))
    ).toBe('/profile/subscription/deactivated');
  });

  it('leaves the root and slash-less paths alone', () => {
    expect(trailingSlashRedirect(at('/'))).toBeNull();
    expect(trailingSlashRedirect(at('/a'))).toBeNull();
  });

  it('never answers with a protocol-relative location', () => {
    expect(trailingSlashRedirect(at('//evil.example/'))).toBeNull();
  });

  it('collapses every run of slashes in one hop, as Next did', () => {
    expect(trailingSlashRedirect(at('/a//'))).toBe('/a/');
    expect(trailingSlashRedirect(at('/a///'))).toBe('/a/');
    expect(trailingSlashRedirect(at('/a//b'))).toBe('/a/b');
    expect(trailingSlashRedirect(at('/a//b/'))).toBe('/a/b/');
    expect(trailingSlashRedirect(at('/a//b//?x=1'))).toBe('/a/b/?x=1');
  });
});
