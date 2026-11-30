import { render } from '@testing-library/react';

import { zwoelfConfig } from './zwoelf-config';
import { hankenGroteskPreloads, ZwoelfFontFaces } from './zwoelf-font-faces';

const renderedCss = () => {
  render(<ZwoelfFontFaces />);

  return [...document.querySelectorAll('style')]
    .map(style => style.textContent)
    .join('');
};

describe('ZwoelfFontFaces', () => {
  it('is the global styles of the tenant', () => {
    expect(zwoelfConfig.GlobalStyles).toBe(ZwoelfFontFaces);
  });

  // The files are served by the site itself: no reader's browser is sent to
  // Google for the font.
  it('declares Hanken Grotesk from its own files, upright and italic', () => {
    const faces = renderedCss()
      .split('@font-face')
      .filter(face => /font-family:\s*'?Hanken Grotesk'?;/.test(face));

    expect(faces).toHaveLength(8);
    expect(faces.filter(face => /font-style:\s*italic/.test(face))).toHaveLength(
      4
    );
    faces.forEach(face => {
      expect(face).toMatch(/font-weight:\s*100 700/);
      expect(face).toMatch(/font-display:\s*swap/);
      expect(face).toMatch(/unicode-range:/);
      expect(face).not.toContain('gstatic');
    });
  });

  it('declares the fallback with the metrics next/font computed', () => {
    const fallback = renderedCss()
      .split('@font-face')
      .find(face => face.includes('Hanken Grotesk Fallback'));

    expect(fallback).toContain("local('Arial')");
    expect(fallback).toMatch(/size-adjust:\s*100\.94%/);
    expect(fallback).toMatch(/ascent-override:\s*99\.07%/);
    expect(fallback).toMatch(/descent-override:\s*30\.02%/);
  });

  // What `next/font` preloaded: the latin files, the only ones every page
  // needs.
  it('names the latin files for preloading', () => {
    expect(hankenGroteskPreloads).toHaveLength(2);
    hankenGroteskPreloads.forEach(href => expect(href).toMatch(/latin/));
  });
});
