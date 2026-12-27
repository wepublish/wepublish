import { render } from '@testing-library/react';

import { BabanewsFontFaces, babanewsFontPreloads } from './babanews-font-faces';
import theme from './theme';

const renderedCss = () => {
  render(<BabanewsFontFaces />);

  return [...document.querySelectorAll('style')]
    .map(style => style.textContent)
    .join('');
};

const facesOf = (family: string) =>
  renderedCss()
    .split('@font-face')
    .filter(face => new RegExp(`font-family:\\s*'?${family}'?;`).test(face));

describe('babanews font faces', () => {
  // Served by the site itself, as next/font did: no reader's browser is sent to Google.
  it('declare Hanken Grotesk from the site itself, upright and italic', () => {
    const faces = facesOf('Hanken Grotesk');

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

  it('declare Merriweather in the four weights next/font asked for', () => {
    const faces = facesOf('Merriweather');

    expect(faces).toHaveLength(2 * 5 * 4);
    ['300', '400', '700', '900'].forEach(weight =>
      expect(
        faces.filter(face =>
          new RegExp(`font-weight:\\s*${weight};`).test(face)
        )
      ).toHaveLength(10)
    );
    faces.forEach(face => {
      expect(face).toMatch(/font-display:\s*swap/);
      expect(face).toMatch(/unicode-range:/);
      expect(face).not.toContain('gstatic');
    });
  });

  it('declare the fallbacks with the metrics next/font computed', () => {
    const css = renderedCss().split('@font-face');
    const hanken = css.find(face => face.includes('Hanken Grotesk Fallback'));
    const merriweather = css.find(face =>
      face.includes('Merriweather Fallback')
    );

    expect(hanken).toContain("local('Arial')");
    expect(hanken).toMatch(/size-adjust:\s*100\.94%/);
    expect(hanken).toMatch(/ascent-override:\s*99\.07%/);
    expect(hanken).toMatch(/descent-override:\s*30\.02%/);

    expect(merriweather).toContain("local('Times New Roman')");
    expect(merriweather).toMatch(/size-adjust:\s*122\.09%/);
    expect(merriweather).toMatch(/ascent-override:\s*80\.59%/);
    expect(merriweather).toMatch(/descent-override:\s*22\.36%/);
  });

  it('name the latin files next/font preloaded', () => {
    expect(babanewsFontPreloads).toHaveLength(4);
    babanewsFontPreloads.forEach(href => expect(href).toMatch(/latin/));
  });

  it('are what the theme sets, ahead of the metric-matched fallback', () => {
    expect(theme.typography.h1.fontFamily).toBe(
      "'Hanken Grotesk','Hanken Grotesk Fallback',sans-serif"
    );
    expect(theme.typography.body1.fontFamily).toBe(
      "'Merriweather','Merriweather Fallback',sans-serif"
    );
  });
});
