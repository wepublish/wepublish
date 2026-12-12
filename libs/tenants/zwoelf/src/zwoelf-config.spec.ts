import theme from './theme';
import { zwoelfConfig } from './zwoelf-config';
import { zwoelfTenant } from './zwoelf-tenant';

describe('zwoelfConfig', () => {
  // The TanStack app brings its own router-aware link; `next/link` cannot be
  // bundled outside Next.
  it('binds no link component', () => {
    expect(zwoelfConfig.builder.elements?.Link).toBeUndefined();
  });

  it('is what the Next flavour is built from, apart from the link', () => {
    const { elements, ...builder } = zwoelfTenant.builder;

    expect(elements?.Link).toBeDefined();
    expect({ ...zwoelfTenant, builder }).toEqual({
      ...zwoelfConfig,
      builder: zwoelfConfig.builder,
    });
  });
});

describe('zwoelf theme', () => {
  // As `next/font` set it: the face, then the Arial-based fallback whose
  // metrics match, so the text does not jump when the face arrives.
  it('sets Hanken Grotesk with its metric-matched fallback', () => {
    const family = "'Hanken Grotesk','Hanken Grotesk Fallback',sans-serif";

    expect(theme.typography.body1.fontFamily).toBe(family);
    expect(theme.typography.h1.fontFamily).toBe(family);
  });
});
