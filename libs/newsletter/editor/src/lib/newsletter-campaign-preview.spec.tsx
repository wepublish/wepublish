import { MockedProvider } from '@apollo/client/testing/react';
import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  NewsletterCampaignPreviewDocument,
  PreviewNewsletterCampaignDocument,
} from '@wepublish/editor/api';
import type { AuthContextState } from '@wepublish/ui/editor';
import { AuthContext } from '@wepublish/ui/editor';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { NewsletterCampaignPreview } from './newsletter-campaign-preview';

vi.mock('@wepublish/ui/editor', async importOriginal => ({
  ...(await importOriginal<object>()),
  UserSearch: ({
    label,
    onUpdateUser,
  }: {
    label: string;
    onUpdateUser: (user: { id: string; name: string } | null) => void;
  }) => (
    <>
      <button
        type="button"
        onClick={() => onUpdateUser({ id: 'user-1', name: 'Muster' })}
      >
        {label}
      </button>
      <button
        type="button"
        onClick={() => onUpdateUser(null)}
      >
        clear
      </button>
    </>
  ),
}));

const previewMock = (result: object) => ({
  request: {
    query: NewsletterCampaignPreviewDocument,
    variables: { id: 'campaign-1' },
  },
  result,
});

const sessionWith = (permissions: string[]): AuthContextState =>
  ({
    session: {
      sessionRoles: [
        { id: 'role', permissions: permissions.map(id => ({ id })) },
      ],
    },
  }) as unknown as AuthContextState;

const renderAt = (
  result: object,
  { mocks = [], auth }: { mocks?: object[]; auth?: AuthContextState } = {}
) =>
  render(
    <ThemeProvider theme={createTheme()}>
      <AuthContext.Provider value={auth ?? {}}>
        <MockedProvider mocks={[previewMock(result), ...mocks] as never}>
          <MemoryRouter initialEntries={['/newsletter/preview/campaign-1']}>
            <Routes>
              <Route
                path="newsletter/preview/:id"
                element={<NewsletterCampaignPreview />}
              />
            </Routes>
          </MemoryRouter>
        </MockedProvider>
      </AuthContext.Provider>
    </ThemeProvider>
  );

describe('NewsletterCampaignPreview', () => {
  it('shows the stored issue in a frame that may not run scripts', async () => {
    renderAt({
      data: { newsletterCampaignPreview: '<html><body>Ausgabe</body></html>' },
    });

    const frame = await screen.findByTitle('newsletter.editor.preview');

    expect(frame.getAttribute('srcdoc')).toBe(
      '<html><body>Ausgabe</body></html>'
    );
    expect(frame.getAttribute('sandbox')).not.toContain('allow-scripts');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-same-origin');
  });

  it('says why the issue could not be rendered', async () => {
    renderAt({
      errors: [{ message: 'Dieser Newsletter existiert nicht (mehr).' }],
    });

    expect(
      await screen.findByText('Dieser Newsletter existiert nicht (mehr).')
    ).toBeTruthy();
  });

  it('shows the issue as one reader receives it', async () => {
    renderAt(
      { data: { newsletterCampaignPreview: '<p>Hallo *|FNAME|*</p>' } },
      {
        mocks: [
          {
            request: {
              query: PreviewNewsletterCampaignDocument,
              variables: { id: 'campaign-1', userId: 'user-1' },
            },
            result: {
              data: { previewNewsletterCampaign: '<p>Hallo Maria</p>' },
            },
          },
        ],
      }
    );

    const frame = await screen.findByTitle('newsletter.editor.preview');

    expect(frame.getAttribute('srcdoc')).toBe('<p>Hallo *|FNAME|*</p>');

    fireEvent.click(screen.getByText('newsletter.editor.previewAs'));

    await vi.waitFor(() =>
      expect(
        screen.getByTitle('newsletter.editor.preview').getAttribute('srcdoc')
      ).toBe('<p>Hallo Maria</p>')
    );

    fireEvent.click(screen.getByText('clear'));

    expect(
      screen.getByTitle('newsletter.editor.preview').getAttribute('srcdoc')
    ).toBe('<p>Hallo *|FNAME|*</p>');
  });

  it('offers no reader without the permission to see people', async () => {
    renderAt(
      { data: { newsletterCampaignPreview: '<p>Ausgabe</p>' } },
      {
        auth: sessionWith(['CAN_GET_NEWSLETTER_CAMPAIGNS', 'CAN_GET_USERS']),
      }
    );

    await screen.findByTitle('newsletter.editor.preview');

    expect(screen.queryByText('newsletter.editor.previewAs')).toBeNull();
  });
});
