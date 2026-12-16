import { MockedProvider } from '@apollo/client/testing/react';
import { render, screen } from '@testing-library/react';
import { NewsletterSmtpAvailableDocument } from '@wepublish/editor/api';
import { useNewsletterSmtp } from './use-newsletter-smtp';

const features = new Set<string>();

vi.mock('@wepublish/ui/editor', async importOriginal => ({
  ...(await importOriginal<object>()),
  useFeature: (feature: string) => features.has(feature),
}));

function Probe() {
  return <span>{useNewsletterSmtp() ? 'smtp' : 'no smtp'}</span>;
}

const renderWith = (available: boolean, asked = vi.fn()) =>
  render(
    <MockedProvider
      mocks={[
        {
          request: { query: NewsletterSmtpAvailableDocument },
          result: () => {
            asked();

            return { data: { newsletterSmtpAvailable: available } };
          },
        },
      ]}
    >
      <Probe />
    </MockedProvider>
  );

describe('useNewsletterSmtp', () => {
  beforeEach(() => features.clear());

  it('is on once the feature is on and the API can send', async () => {
    features.add('newsletter-smtp');
    renderWith(true);

    expect(screen.getByText('no smtp')).toBeTruthy();
    expect(await screen.findByText('smtp')).toBeTruthy();
  });

  it('stays off while the API has no sender or no queue', async () => {
    const asked = vi.fn();

    features.add('newsletter-smtp');
    renderWith(false, asked);

    await vi.waitFor(() => expect(asked).toHaveBeenCalled());
    expect(screen.getByText('no smtp')).toBeTruthy();
  });

  it('does not ask the API while the feature is off', async () => {
    const asked = vi.fn();

    renderWith(true, asked);

    await new Promise(resolve => setTimeout(resolve, 20));
    expect(asked).not.toHaveBeenCalled();
    expect(screen.getByText('no smtp')).toBeTruthy();
  });
});
