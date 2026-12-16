import { getSettings } from '@wepublish/editor/api';

vi.mock('@wepublish/editor/api', () => ({
  getSettings: vi.fn(() => ({ wepOneURL: 'https://one.example.org' })),
  PeerListDocument: {},
}));

describe('network content hooks', () => {
  it('reads the We.Publish One address only when it fetches, never on import', async () => {
    vi.stubEnv('WEP_ONE_URL', '');
    await import('./networkContent.hooks');

    expect(getSettings).not.toHaveBeenCalled();
  });
});
