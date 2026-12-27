import { firstPrintIssueOf } from './first-print-issue';

const issue = (label: string, issueDate: string) => ({
  id: label,
  label,
  title: null,
  issueDate,
});

// in ship order, as the service hands them over
const issues = [
  issue('#116', '2026-09-01'),
  issue('#117', '2026-11-01'),
  issue('#118', '2026-12-23'),
];

describe('firstPrintIssueOf', () => {
  it('names the stored issue and the day its copies count from', () => {
    expect(firstPrintIssueOf({ id: '#117', after: false }, issues)).toEqual({
      issue: issues[1],
      after: null,
      from: '2026-11-01',
    });
  });

  it('names the next issue for «after»: the reader chose the upcoming issue', () => {
    expect(firstPrintIssueOf({ id: '#117', after: true }, issues)).toEqual({
      issue: issues[2],
      after: null,
      // still the day after #117: an issue slipped in between is the next one
      from: '2026-11-02',
    });
  });

  it('names the issue it follows while the first one does not exist yet', () => {
    expect(firstPrintIssueOf({ id: '#118', after: true }, issues)).toEqual({
      issue: null,
      after: issues[2],
      from: '2026-12-24',
    });
  });

  it('crosses a month and a year for the day after', () => {
    expect(
      firstPrintIssueOf({ id: 'x', after: true }, [issue('x', '2026-12-31')])
        ?.from
    ).toBe('2027-01-01');
  });

  it('answers nothing without a stored issue or for one that is gone', () => {
    expect(firstPrintIssueOf(null, issues)).toBeNull();
    expect(firstPrintIssueOf({ id: 'gone', after: false }, issues)).toBeNull();
  });
});
