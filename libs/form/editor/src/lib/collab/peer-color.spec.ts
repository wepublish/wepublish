import { peerColor } from './peer-color';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(start => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;

    return channel <= 0.03928 ?
        channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe('peerColor', () => {
  const ids = Array.from({ length: 200 }, (_, index) => `user-${index}`);
  const colors = new Set(ids.map(peerColor));

  it('gives the same user the same colour', () => {
    expect(peerColor('u1')).toBe(peerColor('u1'));
  });

  it('spreads users over eight strict hex colours', () => {
    expect(colors.size).toBe(8);

    for (const color of colors) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('keeps white text readable on every colour', () => {
    for (const color of colors) {
      expect(1.05 / (luminance(color) + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
