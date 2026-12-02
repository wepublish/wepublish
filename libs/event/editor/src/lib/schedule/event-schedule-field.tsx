import styled from '@emotion/styled';
import {
  Checkbox,
  FormControl,
  FormControlLabel,
  FormGroup,
  FormHelperText,
  FormLabel,
  Radio,
  RadioGroup,
  TextField,
  Typography,
} from '@mui/material';
import { EventScheduleType } from '@wepublish/editor/api';
import { lastSchedulableDay } from '@wepublish/event/schedule';
import { bindComponent, editorForm, useField } from '@wepublish/form/editor';
import { FieldProps, ListInput, ListValue } from '@wepublish/ui/editor';
import { createContext, ReactNode, useContext, useId } from 'react';
import { useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { formatCalendarDay, formatWeekday } from '../event-list/event-format';
import { eventSchema } from '../event.schema';
import { OccurrencePreview, previewOccurrences } from './occurrence-preview';
import {
  duplicateExplicitDate,
  emptyExplicitDate,
  ExplicitDateForm,
  ISO_WEEKDAYS,
  ScheduleForm,
} from './schedule-form';

const { Field } = editorForm.fieldsFor(eventSchema);

const MODES = [
  EventScheduleType.Continuous,
  EventScheduleType.Weekly,
  EventScheduleType.Explicit,
] as const;

const ScheduleNow = createContext(new Date());

const Modes = styled(RadioGroup)`
  display: grid;
  gap: ${({ theme }) => theme.spacing(2)};
`;

const Mode = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(0.5)};
`;

const Example = styled(Typography)`
  margin-left: ${({ theme }) => theme.spacing(4)};
`;

const Panel = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(2)};
  margin-left: ${({ theme }) => theme.spacing(4)};
  padding: ${({ theme }) => theme.spacing(2)};
  border: 1px solid ${({ theme }) => theme.vars.palette.divider};
  border-radius: ${({ theme }) => theme.shape.borderRadius}px;
`;

const Pair = styled.div`
  display: grid;
  grid-template-columns: minmax(9rem, 3fr) minmax(7rem, 2fr);
  gap: ${({ theme }) => theme.spacing(1)};
  align-items: start;
`;

const Row = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(7.5rem, 1fr));
  gap: ${({ theme }) => theme.spacing(1)};
  align-items: start;
`;

const WeekDays = styled(FormGroup)`
  gap: ${({ theme }) => theme.spacing(0.5)};
`;

const pickerLabel = { inputLabel: { shrink: true } } as const;

const revalidate = (
  _value: unknown,
  { trigger }: { trigger: (name: 'schedule') => unknown }
) => {
  void trigger('schedule');
};

function useHorizon() {
  const { t, i18n } = useTranslation();
  const now = useContext(ScheduleNow);

  return t('agenda.schedule.horizon', {
    date: formatCalendarDay(lastSchedulableDay(now), i18n.language),
  });
}

function ScheduleInput({ type }: { type: 'date' | 'time' }) {
  const { ref, ...field } = useField<string | null | undefined>();

  return (
    <TextField
      id={field.id}
      name={field.name}
      inputRef={ref}
      type={type}
      label={field.label}
      value={field.value ?? ''}
      onChange={event => field.onChange(event.target.value)}
      onBlur={field.onBlur}
      disabled={field.disabled}
      error={field.invalid}
      helperText={field.error ?? field.helperText}
      slotProps={{
        ...pickerLabel,
        htmlInput: { readOnly: field.readOnly },
      }}
    />
  );
}

const DateInput = bindComponent(ScheduleInput, { type: 'date' });
const TimeInput = bindComponent(ScheduleInput, { type: 'time' });

function WeekDaysInput() {
  const { i18n } = useTranslation();
  const { ref, ...field } = useField<number[] | null | undefined>();
  const days = field.value ?? [];

  return (
    <FormControl
      component="fieldset"
      error={field.invalid}
      disabled={field.disabled}
    >
      <FormLabel component="legend">{field.label}</FormLabel>
      <WeekDays row>
        {ISO_WEEKDAYS.map((day, index) => (
          <FormControlLabel
            key={day}
            label={formatWeekday(day, i18n.language, 'short')}
            control={
              <Checkbox
                checked={days.includes(day)}
                onChange={(_event, checked) =>
                  field.onChange(
                    checked ?
                      [...days, day].sort((a, b) => a - b)
                    : days.filter(picked => picked !== day)
                  )
                }
                slotProps={{
                  input: {
                    'aria-label': formatWeekday(day, i18n.language, 'long'),
                    ...(index === 0 ? { ref } : {}),
                  },
                }}
              />
            }
          />
        ))}
      </WeekDays>
      {field.error && <FormHelperText>{field.error}</FormHelperText>}
    </FormControl>
  );
}

export const WeekDaysToggles = bindComponent(WeekDaysInput);

function ExplicitDateRow({
  position,
  value,
  onChange,
}: FieldProps<ExplicitDateForm> & { position: number }) {
  const { t } = useTranslation();

  const change =
    (key: keyof ExplicitDateForm) => (event: { target: { value: string } }) =>
      onChange({ ...value, [key]: event.target.value });

  const field = (key: keyof ExplicitDateForm, type: 'date' | 'time') => (
    <TextField
      size="small"
      type={type}
      value={value[key]}
      onChange={change(key)}
      label={t(`agenda.schedule.row.${key}`)}
      slotProps={{
        ...pickerLabel,
        htmlInput: {
          'aria-label': t(
            `agenda.schedule.row${key.charAt(0).toUpperCase()}${key.slice(1)}`,
            { position }
          ),
        },
      }}
    />
  );

  return (
    <Row>
      {field('date', 'date')}
      {field('timeFrom', 'time')}
      {field('timeTo', 'time')}
      {field('openingTime', 'time')}
    </Row>
  );
}

function ExplicitDatesInput() {
  const { t } = useTranslation();
  const { ref: _ref, ...field } = useField<
    ListValue<ExplicitDateForm>[] | null | undefined
  >();
  const horizon = useHorizon();
  const rows = field.value ?? [];

  return (
    <>
      <ListInput<ExplicitDateForm>
        value={rows}
        onChange={field.onChange}
        disabled={field.disabled}
        defaultValue={emptyExplicitDate()}
        showIndex
        dense
        addLabel={t('agenda.schedule.addDate')}
        duplicateLastLabel={t('agenda.schedule.duplicateLast')}
        duplicateValue={duplicateExplicitDate}
      >
        {({ value, onChange }) => (
          <ExplicitDateRow
            position={rows.findIndex(row => row.value === value) + 1}
            value={value}
            onChange={onChange}
          />
        )}
      </ListInput>
      <FormHelperText error={field.invalid}>
        {field.error ?? `${t('agenda.schedule.overnight')} ${horizon}`}
      </FormHelperText>
    </>
  );
}

export const ExplicitDates = bindComponent(ExplicitDatesInput);

function SpanFields({ mode }: { mode: 'continuous' | 'weekly' }) {
  const horizon = <span>{useHorizon()}</span>;

  return mode === 'continuous' ?
      <>
        <Pair>
          <Field
            name="schedule.continuous.dateFrom"
            component={DateInput}
            onValueChange={revalidate}
          />
          <Field
            name="schedule.continuous.timeFrom"
            component={TimeInput}
            onValueChange={revalidate}
          />
        </Pair>
        <Pair>
          <Field
            name="schedule.continuous.dateTo"
            component={DateInput}
            helperText={horizon}
            onValueChange={revalidate}
          />
          <Field
            name="schedule.continuous.timeTo"
            component={TimeInput}
            onValueChange={revalidate}
          />
        </Pair>
        <Pair>
          <Field
            name="schedule.continuous.openingTime"
            component={TimeInput}
            onValueChange={revalidate}
          />
        </Pair>
      </>
    : <>
        <Pair>
          <Field
            name="schedule.weekly.dateFrom"
            component={DateInput}
            onValueChange={revalidate}
          />
          <Field
            name="schedule.weekly.timeFrom"
            component={TimeInput}
            onValueChange={revalidate}
          />
        </Pair>
        <Pair>
          <Field
            name="schedule.weekly.dateTo"
            component={DateInput}
            helperText={horizon}
            onValueChange={revalidate}
          />
          <Field
            name="schedule.weekly.timeTo"
            component={TimeInput}
            onValueChange={revalidate}
          />
        </Pair>
        <Pair>
          <Field
            name="schedule.weekly.openingTime"
            component={TimeInput}
            onValueChange={revalidate}
          />
        </Pair>
      </>;
}

function Count({
  mode,
  preview,
}: {
  mode: EventScheduleType;
  preview: OccurrencePreview;
}) {
  const { t } = useTranslation();

  const text =
    preview.count === null ? ''
    : mode === EventScheduleType.Weekly ?
      t('agenda.schedule.countWeekly', {
        count: preview.count,
        from: preview.timeFrom,
        to: preview.timeTo,
      })
    : t('agenda.schedule.countExplicit', { count: preview.count });

  return (
    <Typography
      data-testid="schedule-count"
      role="status"
      aria-live="polite"
      variant="body2"
    >
      {text}
    </Typography>
  );
}

function ScheduleCount({ mode }: { mode: EventScheduleType }) {
  const now = useContext(ScheduleNow);
  const schedule: ScheduleForm = useWatch({ name: 'schedule' });

  return (
    <Count
      mode={mode}
      preview={previewOccurrences(schedule, now)}
    />
  );
}

function ScheduleModesInput() {
  const { t } = useTranslation();
  const id = useId();
  const { ref, ...field } = useField<EventScheduleType | null | undefined>();

  const panel = (mode: EventScheduleType): ReactNode => {
    switch (mode) {
      case EventScheduleType.Weekly:
        return (
          <>
            <Field
              name="schedule.weekly.weekDays"
              component={WeekDaysToggles}
              onValueChange={revalidate}
            />
            <SpanFields mode="weekly" />
            <ScheduleCount mode={mode} />
          </>
        );
      case EventScheduleType.Explicit:
        return (
          <>
            <Field
              name="schedule.explicit"
              component={ExplicitDates}
              onValueChange={revalidate}
            />
            <ScheduleCount mode={mode} />
          </>
        );
      default:
        return <SpanFields mode="continuous" />;
    }
  };

  return (
    <FormControl
      component="fieldset"
      disabled={field.disabled}
    >
      <FormLabel component="legend">{field.label}</FormLabel>

      <Modes
        name={field.name}
        value={field.value ?? ''}
        onChange={(_event, value) => field.onChange(value as EventScheduleType)}
      >
        {MODES.map((mode, index) => (
          <Mode key={mode}>
            <FormControlLabel
              value={mode}
              label={t(`agenda.schedule.modes.${mode}.label`)}
              control={
                <Radio
                  slotProps={{
                    input: {
                      'aria-describedby': `${id}-${mode}`,
                      ...(index === 0 ? { ref } : {}),
                    },
                  }}
                />
              }
            />
            <Example
              id={`${id}-${mode}`}
              variant="body2"
              color="text.secondary"
            >
              {t(`agenda.schedule.modes.${mode}.example`)}
            </Example>

            {field.value === mode && <Panel>{panel(mode)}</Panel>}
          </Mode>
        ))}
      </Modes>
    </FormControl>
  );
}

const ScheduleModes = bindComponent(ScheduleModesInput);

export function EventScheduleField({ now }: { now: Date }) {
  return (
    <ScheduleNow.Provider value={now}>
      <Field
        name="schedule.scheduleType"
        component={ScheduleModes}
        onValueChange={revalidate}
      />
    </ScheduleNow.Provider>
  );
}
