/**
 * What a banner did on master, checked through the path readers take today:
 * `BannerContainer` → `engagementPrompts` → the banner slot → `Banner`. The
 * prompts are shaped as the migration leaves a banner (one soft, dismissible
 * stage from the first article on, actions of type URL).
 */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  mockAnnouncementPrompt,
  mockEngagementAction,
  mockOperation,
  renderWithProviders,
} from '@wepublish/mocks/website';
import {
  BannerDocumentType,
  EngagementActionRole,
  EngagementPromptsDocument,
} from '@wepublish/website/api';
import { t } from 'i18next';
import { BannerContainer } from './banner-container';
import { BANNER_STORAGE_KEY } from './collapse-banner';

type Stage = Parameters<typeof mockAnnouncementPrompt>[0];

const migrated = (stage: Stage = {}) =>
  mockAnnouncementPrompt({
    title: 'Crowdfunding',
    text: 'Help us',
    dismissible: true,
    collapsible: false,
    hideForMinutes: 1440,
    delaySeconds: 0,
    actions: [
      mockEngagementAction({
        id: 'give',
        label: 'Give',
        url: 'https://example.com/give',
      }),
      mockEngagementAction({
        id: 'later',
        label: 'Later',
        url: '',
        role: EngagementActionRole.Cancel,
      }),
    ],
    ...stage,
  });

const show = (stage?: Stage, tags?: string[]) =>
  renderWithProviders(
    <BannerContainer
      documentType={BannerDocumentType.Article}
      documentId="article-1"
      tags={tags}
    />,
    {
      mocks: [
        mockOperation(EngagementPromptsDocument, {
          variables: () => true,
          maxUsageCount: Number.POSITIVE_INFINITY,
          data: { __typename: 'Query', engagementPrompts: [migrated(stage)] },
        }),
      ],
    }
  );

const banner = () => document.querySelector<HTMLElement>('[data-banner]');

// A new page view: the banner mounts again, as on master after navigating.
const showAgain = (stage?: Stage) => {
  cleanup();

  return show(stage);
};

describe('a migrated banner, as master showed it', () => {
  beforeEach(() => localStorage.clear());

  it('shows title, text and its actions, which lead where they did', async () => {
    show({ cta: 'Every franc counts' });

    expect(await screen.findByText('Crowdfunding')).toBeInTheDocument();
    expect(screen.getByText('Help us')).toBeInTheDocument();
    expect(screen.getByText('Every franc counts')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Give' })).toHaveAttribute(
      'href',
      'https://example.com/give'
    );
  });

  it('waits for its delay before it shows', async () => {
    show({ delaySeconds: 1 });

    await act(() => new Promise(resolve => setTimeout(resolve, 300)));
    expect(screen.queryByText('Crowdfunding')).toBeNull();

    expect(
      await screen.findByText('Crowdfunding', {}, { timeout: 2000 })
    ).toBeInTheDocument();
  });

  it('stays away for hideForMinutes once closed, on the next page as well', async () => {
    const user = userEvent.setup();

    show();
    await user.click(
      await screen.findByRole('button', { name: t('banner.close') })
    );

    expect(screen.queryByText('Crowdfunding')).toBeNull();

    showAgain();
    await act(() => new Promise(resolve => setTimeout(resolve, 50)));

    expect(screen.queryByText('Crowdfunding')).toBeNull();
  });

  it('comes back after closing when hideForMinutes is 0', async () => {
    const user = userEvent.setup();

    show({ hideForMinutes: 0 });
    await user.click(
      await screen.findByRole('button', { name: t('banner.close') })
    );

    showAgain({ hideForMinutes: 0 });

    expect(await screen.findByText('Crowdfunding')).toBeInTheDocument();
  });

  it('closes on its cancel action as on its close button', async () => {
    const user = userEvent.setup();

    show();
    await user.click(await screen.findByText('Later'));

    expect(screen.queryByText('Crowdfunding')).toBeNull();

    showAgain();
    await act(() => new Promise(resolve => setTimeout(resolve, 50)));

    expect(screen.queryByText('Crowdfunding')).toBeNull();
  });

  it('stays closed when the reader closed a banner before the update', async () => {
    localStorage.setItem(BANNER_STORAGE_KEY, String(Date.now()));

    show();
    await act(() => new Promise(resolve => setTimeout(resolve, 50)));

    expect(screen.queryByText('Crowdfunding')).toBeNull();
  });

  it('keeps a collapsible banner on the page, collapsed, once closed', async () => {
    const user = userEvent.setup();

    show({ collapsible: true });
    await user.click(
      await screen.findByRole('button', { name: t('banner.close') })
    );

    await waitFor(() =>
      expect(banner()).toHaveAttribute('data-collapsed', 'true')
    );
  });

  it('shows its html instead of title and text', async () => {
    show({ html: '<p>Own markup</p>' });

    expect(await screen.findByText('Own markup')).toBeInTheDocument();
    expect(screen.queryByText('Help us')).toBeNull();
  });

  it('embeds its url with the tags of the page instead of the content', async () => {
    show({ embedUrl: 'https://embed.example.com/form' }, ['a', 'b']);

    await waitFor(() => expect(banner()).toHaveAttribute('data-embed', 'true'));
    expect(screen.queryByText('Help us')).toBeNull();
  });

  describe('redirects asked for by its embed', () => {
    const redirect = (origin: string, url: string) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin,
            data: { type: 'iframe:redirect', url },
          })
        );
      });

    const start = window.location.href;

    // The test window really navigates; happy-dom can take it back.
    afterEach(() =>
      (
        window as unknown as { happyDOM: { setURL(url: string): void } }
      ).happyDOM.setURL(start)
    );

    it('follows a web url from the embed', async () => {
      show({ embedUrl: 'https://embed.example.com/form' });
      await waitFor(() => expect(banner()).not.toBeNull());

      await redirect('https://embed.example.com', 'https://example.com/thanks');

      await waitFor(() =>
        expect(window.location.href).toBe('https://example.com/thanks')
      );
    });

    it('ignores other origins and urls that are no web pages', async () => {
      show({ embedUrl: 'https://embed.example.com/form' });
      await waitFor(() => expect(banner()).not.toBeNull());

      await redirect('https://evil.example.com', 'https://example.com/thanks');
      await redirect('https://embed.example.com', 'javascript:alert(1)');

      await act(() => new Promise(resolve => setTimeout(resolve, 50)));

      expect(window.location.href).toBe(start);
    });
  });
});
