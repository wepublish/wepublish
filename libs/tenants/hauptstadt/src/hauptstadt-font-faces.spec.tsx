import { render } from '@testing-library/react';

import { hauptstadtFontPreloads } from './hauptstadt-font-faces';
import { HauptstadtGlobalStyles } from './hauptstadt-tenant';
import theme, { contentTheme } from './theme';

const renderedCss = () => {
  render(<HauptstadtGlobalStyles />);

  return [...document.querySelectorAll('style')]
    .map(style => style.textContent)
    .join('');
};

const facesOf = (family: string) =>
  renderedCss()
    .split('@font-face')
    .filter(face => new RegExp(`font-family:\\s*${family};`).test(face));

describe('hauptstadt font faces', () => {
  it('declare Tiempos in the four weights next/font/local served, upright and italic', () => {
    const faces = facesOf('Tiempos');

    expect(faces).toHaveLength(8);
    expect(
      faces.filter(face => /font-style:\s*italic/.test(face))
    ).toHaveLength(4);
    expect(
      faces.map(face => face.match(/font-weight:\s*(\d+)/)?.[1]).sort()
    ).toEqual(['400', '400', '500', '500', '600', '600', '800', '800']);
  });

  it('declare ABCWhyte in the seven weights the theme uses, upright and italic', () => {
    const faces = facesOf('ABCWhyte');

    expect(faces).toHaveLength(14);
    expect(
      faces.filter(face => /font-style:\s*italic/.test(face))
    ).toHaveLength(7);
  });

  it('serve every face from the site itself, swapped in', () => {
    [...facesOf('Tiempos'), ...facesOf('ABCWhyte')].forEach(face => {
      expect(face).toMatch(/font-display:\s*swap/);
      expect(face).toMatch(/format\('woff2'\)/);
      expect(face).not.toContain('file://');
    });
  });

  it('declare the fallbacks with the metrics next/font computed', () => {
    const css = renderedCss();
    const fallback = (family: string) =>
      css.split('@font-face').find(face => face.includes(`${family} Fallback`));

    expect(fallback('Tiempos')).toContain("local('Arial')");
    expect(fallback('Tiempos')).toMatch(/size-adjust:\s*105\.61%/);
    expect(fallback('Tiempos')).toMatch(/ascent-override:\s*100\.46%/);
    expect(fallback('Tiempos')).toMatch(/descent-override:\s*23\.67%/);
    expect(fallback('ABCWhyte')).toMatch(/size-adjust:\s*104\.4%/);
    expect(fallback('ABCWhyte')).toMatch(/ascent-override:\s*101\.25%/);
    expect(fallback('ABCWhyte')).toMatch(/descent-override:\s*36\.97%/);
  });

  it('keep the print styles next to the fonts', () => {
    expect(renderedCss()).toContain('@media print');
  });

  it('preload every face, as next/font did', () => {
    expect(hauptstadtFontPreloads).toHaveLength(22);
  });

  it('are what the themes set, ahead of the metric-matched fallback', () => {
    expect(theme.typography.body1.fontFamily).toBe(
      'ABCWhyte,ABCWhyte Fallback,sans-serif'
    );
    expect(contentTheme.typography.body1.fontFamily).toBe(
      'Tiempos,Tiempos Fallback,sans-serif'
    );
  });
});
