import { render } from '@testing-library/react';

import { onlinereportsFontPreloads } from './onlinereports-font-faces';
import { OnlineReportsGlobalStyles } from './onlinereports-global-styles';
import { onlinereportsTenant } from './onlinereports-tenant';
import theme from './theme';

const renderFaces = () => {
  render(<OnlineReportsGlobalStyles />);

  const faces = [...document.querySelectorAll('style')]
    .map(style => style.textContent)
    .join('')
    .split('@font-face');

  return (family: string) =>
    faces.filter(face =>
      new RegExp(`font-family:\\s*'?${family}'?;`).test(face)
    );
};

describe('onlinereports font faces', () => {
  it('are part of the tenant global styles', () => {
    expect(onlinereportsTenant.GlobalStyles).toBe(OnlineReportsGlobalStyles);
  });

  it('declare Inter 300-700 and Lora 600 italic from the site itself', () => {
    const facesOf = renderFaces();
    const inter = facesOf('Inter');
    const lora = facesOf('Lora');

    expect(inter).toHaveLength(7);
    expect(lora).toHaveLength(7);
    inter.forEach(face => {
      expect(face).toMatch(/font-style:\s*normal/);
      expect(face).toMatch(/font-weight:\s*300 700/);
    });
    lora.forEach(face => {
      expect(face).toMatch(/font-style:\s*italic/);
      expect(face).toMatch(/font-weight:\s*600/);
    });
    [...inter, ...lora].forEach(face => {
      expect(face).toMatch(/font-display:\s*swap/);
      expect(face).toMatch(/unicode-range:/);
      expect(face).not.toContain('file://');
      expect(face).not.toContain('gstatic');
    });
  });

  it('declare the fallbacks with the metrics next/font computed', () => {
    const facesOf = renderFaces();
    const [inter] = facesOf('Inter Fallback');
    const [lora] = facesOf('Lora Fallback');

    expect(inter).toContain("local('Arial')");
    expect(inter).toMatch(/size-adjust:\s*107\.12%/);
    expect(inter).toMatch(/ascent-override:\s*90\.44%/);
    expect(lora).toContain("local('Times New Roman')");
    expect(lora).toMatch(/size-adjust:\s*115\.2%/);
    expect(lora).toMatch(/descent-override:\s*23\.78%/);
  });

  it('preload the latin files next/font preloaded', () => {
    expect(onlinereportsFontPreloads).toHaveLength(2);
    onlinereportsFontPreloads.forEach(href => expect(href).toMatch(/latin\./));
  });

  it('are what the theme sets, ahead of the metric-matched fallback', () => {
    expect(theme.typography.body1.fontFamily).toBe(
      "'Inter','Inter Fallback',sans-serif"
    );
    expect(theme.typography.subtitle2.fontFamily).toBe(
      "'Lora','Lora Fallback',sans-serif"
    );
  });
});
