import { act, render, screen } from '@testing-library/react';

import { AdsProvider, useAdsContext } from '../context/ads-context';
import { REVIVE_SCRIPT_URL, ReviveScript } from './revive-script';

type ReviveWindow = Window & { reviveAsync?: object };

const Status = () => <output>{useAdsContext().reviveStatus}</output>;

const renderScript = () =>
  render(
    <AdsProvider>
      <ReviveScript />
      <Status />
    </AdsProvider>
  );

const reviveScripts = () =>
  document.querySelectorAll<HTMLScriptElement>(
    `script[src="${REVIVE_SCRIPT_URL}"]`
  );

const fire = (type: 'load' | 'error') =>
  act(() => {
    reviveScripts()[0].dispatchEvent(new Event(type));
  });

describe('ReviveScript', () => {
  afterEach(() => {
    reviveScripts().forEach(script => script.remove());
    delete (window as ReviveWindow).reviveAsync;
  });

  it('marks revive ready once its script has loaded', () => {
    (window as ReviveWindow).reviveAsync = {};
    renderScript();

    fire('load');

    expect(screen.getByRole('status')).toHaveTextContent('ready');
  });

  it('marks revive blocked when the script fails or loads without revive', () => {
    renderScript();
    fire('error');
    expect(screen.getByRole('status')).toHaveTextContent('blocked');
  });

  it('adds the script once and is ready again on a remount', () => {
    (window as ReviveWindow).reviveAsync = {};
    const { unmount } = renderScript();
    fire('load');
    unmount();

    renderScript();

    expect(reviveScripts()).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('ready');
  });
});
