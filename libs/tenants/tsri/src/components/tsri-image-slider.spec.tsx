import { act } from '@testing-library/react';
import {
  mockImageGalleryBlock,
  renderWithProviders,
} from '@wepublish/mocks/website';

import { TsriImageSlider } from './tsri-image-slider';

describe('TsriImageSlider', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(
          private callback: (entries: { isIntersecting: boolean }[]) => void
        ) {}
        observe() {
          this.callback([{ isIntersecting: true }]);
        }
        disconnect = vi.fn();
      }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows the swipe hint arrow for 15 seconds once the slider is in view', () => {
    const { container } = renderWithProviders(
      <TsriImageSlider {...mockImageGalleryBlock()} />
    );
    const hint = () => container.querySelector('svg[viewBox="0 0 44 44"]');

    expect(hint()).toBeNull();

    act(() => vi.advanceTimersByTime(1000));
    // the fading hint gets other styles than the showing one
    const showing = hint()?.getAttribute('class');
    expect(showing).toBeTruthy();

    act(() => vi.advanceTimersByTime(14_999));
    expect(hint()?.getAttribute('class')).toBe(showing);

    act(() => vi.advanceTimersByTime(1));
    expect(hint()?.getAttribute('class')).not.toBe(showing);
  });
});
