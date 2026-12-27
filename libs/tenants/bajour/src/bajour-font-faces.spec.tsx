import { render } from '@testing-library/react';

import { BajourFontFaces, robotoPreloads } from './bajour-font-faces';
import { bajourTenant } from './bajour-tenant';
import theme from './styles/theme';

const renderedCss = () => {
  render(<BajourFontFaces />);

  return [...document.querySelectorAll('style')]
    .map(style => style.textContent)
    .join('');
};

describe('bajour font faces', () => {
  it('are the tenant global styles', () => {
    expect(bajourTenant.GlobalStyles).toBe(BajourFontFaces);
  });

  // What next/font/google served: 9 subsets, upright and italic, each in the 6 weights the theme asked for.
  it('declare Roboto from the site itself in every weight next/font declared', () => {
    const faces = renderedCss()
      .split('@font-face')
      .filter(face => /font-family:\s*'?Roboto'?;/.test(face));

    expect(faces).toHaveLength(108);
    expect(
      faces.filter(face => /font-style:\s*italic/.test(face))
    ).toHaveLength(54);

    for (const weight of [100, 300, 400, 500, 700, 900]) {
      expect(
        faces.filter(face =>
          new RegExp(`font-weight:\\s*${weight};`).test(face)
        )
      ).toHaveLength(18);
    }

    faces.forEach(face => {
      expect(face).toMatch(/font-display:\s*swap/);
      expect(face).toMatch(/unicode-range:/);
      expect(face).not.toContain('gstatic');
      expect(face).not.toContain('file:');
    });
  });

  it('declare the fallback with the metrics next/font computed', () => {
    const fallback = renderedCss()
      .split('@font-face')
      .find(face => face.includes('Roboto Fallback'));

    expect(fallback).toContain("local('Arial')");
    expect(fallback).toMatch(/size-adjust:\s*99\.78%/);
    expect(fallback).toMatch(/ascent-override:\s*92\.98%/);
    expect(fallback).toMatch(/descent-override:\s*24\.47%/);
  });

  it('name the latin files next/font preloaded', () => {
    expect(robotoPreloads).toHaveLength(2);
    robotoPreloads.forEach(href => expect(href).toMatch(/latin\./));
  });

  it('are what the theme sets, ahead of the metric-matched fallback', () => {
    const family = "'Roboto','Roboto Fallback',sans-serif";

    expect(theme.typography.body1.fontFamily).toBe(family);
    expect(theme.typography.h1.fontFamily).toBe(family);
  });
});
