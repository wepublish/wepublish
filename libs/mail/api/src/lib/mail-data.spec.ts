import { templateUsesPurl } from './mail-data';

describe('templateUsesPurl', () => {
  it.each([
    [
      'the code in a link',
      { htmlContent: '<a href="https://zwoelf.ch/code/{{purlCode}}">Los</a>' },
    ],
    ['the typed code', { textContent: 'Ihr Code: {{ purlCode }}' }],
    ['the QR code', { htmlContent: '{{PURLQR}}' }],
    ['the subject', { subject: 'Code {{purlCode}}' }],
  ])('holds when a template shows %s', (_name, template) => {
    expect(templateUsesPurl(template)).toBe(true);
  });

  // The ready-made link is gone: a template still asking for it shows nothing,
  // so no code is issued for it either.
  it('does not hold for the former {{purl}}', () => {
    expect(
      templateUsesPurl({ htmlContent: '<a href="{{purl}}">Anmelden</a>' })
    ).toBe(false);
  });

  it('does not hold for a template without any of them', () => {
    expect(
      templateUsesPurl({
        subject: 'Hallo {{user_firstName}}',
        htmlContent: '<a href="{{jwt}}">Login</a> {{purlx}}',
        textContent: null,
      })
    ).toBe(false);
  });
});
