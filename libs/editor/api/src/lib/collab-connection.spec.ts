import {
  liveCollabConnection,
  reportCollabConnection,
  subscribeCollabConnection,
} from './collab-connection';

describe('collab connection', () => {
  const first = {};
  const second = {};

  afterEach(() => {
    reportCollabConnection(first, undefined);
    reportCollabConnection(second, undefined);
  });

  it('knows nothing while no form is collaborating', () => {
    expect(liveCollabConnection()).toBeUndefined();
  });

  it('shows the latest report and falls back when that form closes', () => {
    reportCollabConnection(first, { state: 'connected' });
    reportCollabConnection(second, { state: 'failing', cause: 4404 });

    expect(liveCollabConnection()).toEqual({ state: 'failing', cause: 4404 });

    reportCollabConnection(second, undefined);

    expect(liveCollabConnection()).toEqual({ state: 'connected' });
  });

  it('tells its subscribers', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeCollabConnection(listener);

    reportCollabConnection(first, { state: 'connected' });
    unsubscribe();
    reportCollabConnection(first, undefined);

    expect(listener).toHaveBeenCalledTimes(1);
  });
});
