import { MenuItem, TextField } from '@mui/material';
import { PrintIssueChoicesQuery } from '@wepublish/editor/api';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

type Issue = PrintIssueChoicesQuery['printIssues'][number];

/** «Abo-Start» as a subscription stores it. */
export type FirstPrintIssueValue = {
  /** the issue the subscription starts with, or with `after` the one before it */
  id: string;
  /** it starts with the issue after that one, which staff have not created yet */
  after: boolean;
};

const NONE = '';
const NEXT = 'next';

export type FirstPrintIssueSelectProps = {
  value: FirstPrintIssueValue | null;
  onChange(value: FirstPrintIssueValue | null): void;
  issues: Issue[];
  disabled?: boolean;
  labelId: string;
};

/**
 * Names the issue a subscription starts with. «After #117», stored when the
 * reader chose the upcoming issue before it existed, reads as #118 once that
 * is created; what is stored only changes when staff choose something else.
 */
export function FirstPrintIssueSelect({
  value,
  onChange,
  issues,
  disabled,
  labelId,
}: FirstPrintIssueSelectProps) {
  const { t } = useTranslation();
  const inShipOrder = useMemo(
    () => [...issues].sort((a, b) => a.issueDate.localeCompare(b.issueDate)),
    [issues]
  );
  const last = inShipOrder[inShipOrder.length - 1];
  const storedAt =
    value ? inShipOrder.findIndex(({ id }) => id === value.id) : -1;
  const selected =
    !value || storedAt < 0 ? NONE
    : !value.after ? value.id
    : (inShipOrder[storedAt + 1]?.id ?? NEXT);

  return (
    <TextField
      select
      value={selected}
      disabled={disabled}
      onChange={event => {
        const key = event.target.value;

        onChange(
          key === NONE ? null
          : key === NEXT ?
            last ? { id: last.id, after: true }
            : null
          : { id: key, after: false }
        );
      }}
      fullWidth
      slotProps={{ select: { labelId, displayEmpty: true } }}
    >
      <MenuItem value={NONE}>
        {t('userSubscriptionEdit.firstPrintIssueNone')}
      </MenuItem>

      {last && (
        <MenuItem value={NEXT}>
          {t('userSubscriptionEdit.firstPrintIssueNext', {
            label: last.label,
          })}
        </MenuItem>
      )}

      {[...inShipOrder].reverse().map(issue => (
        <MenuItem
          key={issue.id}
          value={issue.id}
        >
          {issue.title ? `${issue.label} · ${issue.title}` : issue.label}
        </MenuItem>
      ))}
    </TextField>
  );
}
