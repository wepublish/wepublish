import { puckAiContext, puckAiDesignInstructions } from './puck-ai-context';

const settings = {
  theme: {
    palette: { primary: { main: '#e91e63' }, secondary: { main: '#00897b' } },
    typography: { fontFamily: 'Merriweather, serif' },
  },
  fonts: [
    { name: 'Merriweather', weight: ['400', '700'], style: ['normal'] },
    { name: 'Inter', weight: ['500'], style: ['normal', 'italic'] },
  ],
};

describe('puckAiContext', () => {
  it('tells the AI about the website theme and its fonts', () => {
    const context = puckAiContext(settings);

    expect(context).toContain('We.Publish');
    expect(context).toContain('#e91e63');
    expect(context).toContain('Merriweather (400, 700; normal)');
    expect(context).toContain('Inter (500; normal, italic)');
  });

  it('explains how images get onto a page', () => {
    expect(puckAiContext(settings)).toContain('uploadImageFromUrl');
    expect(puckAiContext(settings)).toContain('searchImages');
  });

  it('still describes the CMS when the website has no settings yet', () => {
    const context = puckAiContext(null);

    expect(context).toContain('We.Publish');
    expect(context).not.toContain('Fonts');
  });

  it('keeps a huge theme from flooding the prompt', () => {
    const huge = {
      theme: { palette: { notes: 'x'.repeat(20_000) } },
      fonts: [],
    };

    expect(puckAiContext(huge).length).toBeLessThan(6_000);
  });
});

describe('puckAiDesignInstructions', () => {
  it('asks designed components to use the theme fonts and colours', () => {
    const instructions = puckAiDesignInstructions(settings);

    expect(instructions).toContain('Merriweather');
    expect(instructions).toContain('#e91e63');
  });
});
