import type { PublicPrintIssueView } from '../print-issue-start.service';
import { dbDateToYmd, ymdToDbDate } from '../rules/dates';

/** «Abo-Start» as a subscription stores it. */
export type FirstPrintIssueRef = {
  /** the issue the subscription starts with, or with `after` the one before it */
  id: string;
  /** the reader chose the upcoming issue before staff created it */
  after: boolean;
};

/** The issue a subscription's «Abo-Start» stands for. */
export type FirstPrintIssueView = {
  /** the first issue; null until staff created it */
  issue: PublicPrintIssueView | null;
  /** while there is no such issue yet: the one it follows */
  after: PublicPrintIssueView | null;
  /** the day its copies count from (YYYY-MM-DD), as the print lists read it */
  from: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The first day a copy counts for a subscription: the ship day of its first
 * issue as it is now, or the day after the issue it follows. Read from the
 * issue, so correcting a ship day moves the subscriptions along.
 */
export function firstIssueDay(issueDate: string, after: boolean): string {
  return after ?
      dbDateToYmd(new Date(ymdToDbDate(issueDate).getTime() + DAY_MS))
    : issueDate;
}

/** `issues` in ship order. Null without a stored issue, or for one that is gone. */
export function firstPrintIssueOf(
  ref: FirstPrintIssueRef | null,
  issues: PublicPrintIssueView[]
): FirstPrintIssueView | null {
  const index = ref ? issues.findIndex(({ id }) => id === ref.id) : -1;
  const stored = issues[index];

  if (!ref || !stored) {
    return null;
  }

  const from = firstIssueDay(stored.issueDate, ref.after);

  if (!ref.after) {
    return { issue: stored, after: null, from };
  }

  const next = issues[index + 1] ?? null;

  return { issue: next, after: next ? null : stored, from };
}
