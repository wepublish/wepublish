import { render } from '@testing-library/react';
import {
  useWebsiteBuilder,
  WebsiteBuilderProvider,
} from './website-builder.context';

const start = new Date(2026, 9, 17, 14);
const end = new Date(2026, 9, 19, 16);

const FormattedDates = () => {
  const { date } = useWebsiteBuilder();

  return (
    <>
      <p>{date.format(start)}</p>
      <p>{date.formatRange(start, end)}</p>
      <p>{date.formatRange(start, null)}</p>
    </>
  );
};

const texts = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('p')).map(
    paragraph => paragraph.textContent
  );

describe('WebsiteBuilderContext', () => {
  it('should render successfully', () => {
    const { baseElement } = render(<WebsiteBuilderProvider />);
    expect(baseElement).toBeTruthy();
  });

  it('formats a date range from its start and end by default', () => {
    const { container } = render(<FormattedDates />);

    expect(texts(container)).toEqual([
      start.toString(),
      `${start.toString()} – ${end.toString()}`,
      start.toString(),
    ]);
  });

  it('keeps the date format of the parent next to the range format of a tenant', () => {
    const { container } = render(
      <WebsiteBuilderProvider date={{ format: () => 'Datum' }}>
        <WebsiteBuilderProvider
          date={{ formatRange: (_, to) => (to ? 'Zeitraum' : 'Beginn') }}
        >
          <FormattedDates />
        </WebsiteBuilderProvider>
      </WebsiteBuilderProvider>
    );

    expect(texts(container)).toEqual(['Datum', 'Zeitraum', 'Beginn']);
  });
});
