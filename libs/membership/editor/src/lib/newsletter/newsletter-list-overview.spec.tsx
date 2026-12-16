import { screen, waitFor, within } from '@testing-library/react';
import { renderFormRoutes } from '@wepublish/form/editor/testing';
import {
  CanCreateNewsletterList,
  CanDeleteNewsletterList,
  CanGetNewsletterLists,
} from '@wepublish/permissions';
import { AuthContext, type AuthContextState } from '@wepublish/ui/editor';
import i18next from 'i18next';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';

import {
  deleteNewsletterListMock,
  newsletterListFixture,
  newsletterListsMock,
  sessionWith,
} from '../../testing/newsletter-mocks';
import {
  NewsletterListOverview,
  NewsletterListTable,
} from './newsletter-list-overview';

const i18n = i18next.createInstance();

void i18n.init({
  lng: 'en',
  initImmediate: false,
  interpolation: { escapeValue: false },
  resources: {
    en: {
      translation: {
        newsletter: {
          overview: { deleteBody: '«{{list}}» goes for good.' },
        },
      },
    },
  },
});

const deleted = vi.fn<(id: string) => void>();

const morning = newsletterListFixture();
const members = newsletterListFixture({
  id: 'list-2',
  name: 'Mitgliederpost',
  slug: 'mitgliederpost',
  active: false,
  requiresSubscription: true,
  anyMemberPlan: true,
  autoSubscribe: false,
});

const everyone = sessionWith(
  CanGetNewsletterLists.id,
  CanCreateNewsletterList.id,
  CanDeleteNewsletterList.id
);

const renderOverview = (session: AuthContextState = everyone) =>
  renderFormRoutes(
    { '/newsletters': <NewsletterListOverview /> },
    {
      route: '/newsletters',
      mocks: [
        newsletterListsMock([morning, members]),
        deleteNewsletterListMock(deleted),
      ],
      wrapper: ({ children }: { children: ReactNode }) => (
        <I18nextProvider i18n={i18n}>
          <AuthContext.Provider value={session}>
            {children}
          </AuthContext.Provider>
        </I18nextProvider>
      ),
    }
  );

const loaded = () => screen.findByRole('link', { name: 'Morgenbriefing' });

const rowOf = (name: string) => {
  const row = screen.getByRole('link', { name }).closest('tr');

  if (!row) {
    throw new Error(`No row for ${name}`);
  }

  return within(row);
};

beforeEach(() => {
  deleted.mockClear();
});

describe('NewsletterListOverview', () => {
  it('is memoised by the React Compiler', () => {
    expect(NewsletterListTable.toString()).toMatch(/\$\[\d+\]/);
  });

  it('shows the lists with their access and links each to its edit page', async () => {
    renderOverview();

    await loaded();

    expect(
      screen.getByRole('heading', { name: 'newsletter.overview.title' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Morgenbriefing' })
    ).toHaveAttribute('href', '/newsletters/edit/list-1');

    const morningRow = rowOf('Morgenbriefing');

    expect(morningRow.getByText('morgenbriefing')).toBeInTheDocument();
    expect(
      morningRow.getByText('newsletter.overview.everyone')
    ).toBeInTheDocument();
    expect(morningRow.getByText('–')).toBeInTheDocument();
    expect(morningRow.getByText('yes')).toBeInTheDocument();

    const membersRow = rowOf('Mitgliederpost');

    expect(
      membersRow.getByText('newsletter.overview.subscribersOnly')
    ).toBeInTheDocument();
    expect(membersRow.getAllByText('no')).toHaveLength(2);
  });

  it('opens the create page', async () => {
    const { user, currentPath } = renderOverview();

    await loaded();
    await user.click(
      screen.getByRole('link', { name: 'newsletter.overview.create' })
    );

    expect(currentPath()).toBe('/newsletters/create');
  });

  it('deletes a list after asking', async () => {
    const { user } = renderOverview();

    await loaded();
    await user.click(
      rowOf('Mitgliederpost').getByRole('button', { name: 'delete' })
    );

    const dialog = within(
      await screen.findByRole('dialog', {
        name: 'newsletter.overview.deleteTitle',
      })
    );

    expect(
      dialog.getByText('«Mitgliederpost» goes for good.')
    ).toBeInTheDocument();
    expect(deleted).not.toHaveBeenCalled();

    await user.click(
      dialog.getByRole('button', { name: 'newsletter.overview.deleteConfirm' })
    );

    await waitFor(() => expect(deleted).toHaveBeenCalledWith('list-2'));
    expect(await screen.findByText('toast.deletedSuccess')).toBeInTheDocument();
  });

  it('keeps the list when the question is cancelled', async () => {
    const { user } = renderOverview();

    await loaded();
    await user.click(
      rowOf('Morgenbriefing').getByRole('button', { name: 'delete' })
    );
    await user.click(
      within(
        await screen.findByRole('dialog', {
          name: 'newsletter.overview.deleteTitle',
        })
      ).getByRole('button', { name: 'cancel' })
    );

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    );
    expect(deleted).not.toHaveBeenCalled();
  });

  it('only lists the lists for someone who may not create or delete them', async () => {
    renderOverview(sessionWith(CanGetNewsletterLists.id));

    await loaded();

    expect(
      screen.queryByRole('link', { name: 'newsletter.overview.create' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'delete' })
    ).not.toBeInTheDocument();
  });

  it('turns away someone who may not see newsletter lists', () => {
    renderOverview(sessionWith(CanCreateNewsletterList.id));

    expect(screen.getByText('permissions.noAccess')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
