import { MockedProvider } from '@apollo/client/testing/react';
import { renderHook, waitFor } from '@testing-library/react';
import { WebsiteSettingsDocument } from '@wepublish/editor/api';
import { mockOperation, mockWebsiteSettings } from '@wepublish/mocks/website';
import { ReactNode } from 'react';
import { useWebsiteThemeColors } from './use-website-theme-colors';

const colorsFor = async (theme: object) => {
  const settings = mockOperation(WebsiteSettingsDocument, {
    variables: {},
    data: {
      __typename: 'Query',
      websiteSettings: mockWebsiteSettings({ theme }),
    },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MockedProvider mocks={[settings]}>{children}</MockedProvider>
  );
  const { result } = renderHook(() => useWebsiteThemeColors(), { wrapper });

  await waitFor(() => expect(result.current).toBeDefined());

  return result.current;
};

describe('useWebsiteThemeColors', () => {
  it('offers the colors of a theme that sets only some of them', async () => {
    expect(
      await colorsFor({
        palette: { primary: { main: '#006400' }, background: {} },
      })
    ).toEqual(['#006400']);
  });

  it('offers every color of a whole theme once', async () => {
    expect(await colorsFor(mockWebsiteSettings().theme as object)).toEqual([
      '#1976d2',
      '#ffffff',
      '#9c27b0',
      '#ff9800',
      '#000000',
      '#0288d1',
      '#2e7d32',
      '#d32f2f',
      '#ed6c02',
      '#212121',
      '#fafafa',
    ]);
  });
});
