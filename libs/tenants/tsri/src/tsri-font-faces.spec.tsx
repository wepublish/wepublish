import { render } from '@testing-library/react';

import { TsriGlobalStyles } from './components/tsri-global-styles';
import theme from './theme';
import { hankenGroteskPreloads } from './tsri-font-faces';
import { tsriTenant } from './tsri-tenant';

const renderedCss = () => {
  render(<TsriGlobalStyles />);

  return [...document.querySelectorAll('style')]
    .map(style => style.textContent)
    .join('');
};

describe('tsri font faces', () => {
  it('are part of the tenant global styles', () => {
    expect(tsriTenant.GlobalStyles).toBe(TsriGlobalStyles);
  });

  it('declare Hanken Grotesk from the site itself, upright and italic', () => {
    const faces = renderedCss()
      .split('@font-face')
      .filter(face => /font-family:\s*'?Hanken Grotesk'?;/.test(face));

    expect(faces).toHaveLength(8);
    expect(
      faces.filter(face => /font-style:\s*italic/.test(face))
    ).toHaveLength(4);
    faces.forEach(face => {
      expect(face).toMatch(/font-weight:\s*100 700/);
      expect(face).toMatch(/font-display:\s*swap/);
      expect(face).toMatch(/unicode-range:/);
      expect(face).not.toContain('gstatic');
    });
  });

  it('declare the fallback with the metrics next/font computed', () => {
    const fallback = renderedCss()
      .split('@font-face')
      .find(face => face.includes('Hanken Grotesk Fallback'));

    expect(fallback).toContain("local('Arial')");
    expect(fallback).toMatch(/size-adjust:\s*100\.94%/);
    expect(fallback).toMatch(/ascent-override:\s*99\.07%/);
    expect(fallback).toMatch(/descent-override:\s*30\.02%/);
  });

  it('keep the tsri css variables', () => {
    expect(renderedCss()).toContain('--sizing-factor');
  });

  it('name the latin files next/font preloaded', () => {
    expect(hankenGroteskPreloads).toHaveLength(2);
    hankenGroteskPreloads.forEach(href => expect(href).toMatch(/latin/));
  });

  it('are what the theme sets, ahead of the metric-matched fallback', () => {
    const family = "'Hanken Grotesk','Hanken Grotesk Fallback',sans-serif";

    expect(theme.typography.body1.fontFamily).toBe(family);
    expect(theme.typography.h1.fontFamily).toBe(family);
  });
});
