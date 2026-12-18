import { render } from '@testing-library/react';

import { WepTenantGlobalStyles } from './components/wep-tenant-global-styles';
import theme from './theme';
import { wepublishSiteFontPreloads } from './wep-font-faces';
import { wepublishSiteTenant } from './wepublish-site-tenant';

const renderedCss = () => {
  render(<WepTenantGlobalStyles />);

  return [...document.querySelectorAll('style')]
    .map(style => style.textContent)
    .join('');
};

const facesOf = (family: string) =>
  renderedCss()
    .split('@font-face')
    .filter(face =>
      new RegExp(`font-family:\\s*'?${family}'?;`).test(face ?? '')
    );

describe('we.publish site font faces', () => {
  it('are part of the tenant global styles', () => {
    expect(wepublishSiteTenant.GlobalStyles).toBe(WepTenantGlobalStyles);
  });

  it.each([
    ['Bricolage Grotesque', 3, /font-weight:\s*200 800/],
    ['Archivo', 3, /font-weight:\s*100 900/],
    ['Space Mono', 6, /font-weight:\s*(400|700);/],
  ])(
    'declare %s from the site itself, one face per subset',
    (family, count, weight) => {
      const faces = facesOf(family);

      expect(faces).toHaveLength(count);
      faces.forEach(face => {
        expect(face).toMatch(weight);
        expect(face).toMatch(/font-display:\s*swap/);
        expect(face).toMatch(/unicode-range:/);
        expect(face).toMatch(/\.woff2/);
        expect(face).not.toContain('gstatic');
      });
    }
  );

  it.each([
    ['Bricolage Grotesque', '88.21%', '25.61%', '105.43%'],
    ['Archivo', '88.96%', '21.28%', '98.70%'],
    ['Space Mono', '81.58%', '26.30%', '137.28%'],
  ])(
    'declare the fallback of %s with the metrics next/font computed',
    (family, ascent, descent, sizeAdjust) => {
      const fallback = facesOf(`${family} Fallback`)[0].replace(/\s/g, '');

      expect(fallback).toContain("local('Arial')");
      expect(fallback).toContain(`ascent-override:${ascent}`);
      expect(fallback).toContain(`descent-override:${descent}`);
      expect(fallback).toContain(`size-adjust:${sizeAdjust}`);
    }
  );

  it('name the latin files next/font preloaded', () => {
    expect(wepublishSiteFontPreloads).toHaveLength(4);
    wepublishSiteFontPreloads.forEach(href => expect(href).toMatch(/latin\./));
  });

  it('are what the theme sets, ahead of the metric-matched fallbacks', () => {
    expect(theme.typography.h1.fontFamily).toBe(
      "'Bricolage Grotesque','Bricolage Grotesque Fallback',sans-serif"
    );
    expect(theme.typography.body1.fontFamily).toContain(
      "'Archivo','Archivo Fallback',sans-serif"
    );
  });
});
