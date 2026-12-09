import { Button, FormControl, FormLabel, Stack } from '@mui/material';
import { SettingName } from '@wepublish/editor/api';
import { fieldComponent, useField } from '@wepublish/form/editor';
import {
  InfoTooltip,
  PrintBexioKindsFields,
  printBexioKindsOf,
  PrintExportOptionsFields,
  printExportOptionsOf,
} from '@wepublish/ui/editor';
import {
  formatIssueLabel,
  type IssueCounting,
  LABEL_FORMAT_PRESETS,
} from '@wepublish/utils';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

const previewIssues = (counting: IssueCounting) =>
  counting === 'continuous' ?
    [
      { number: 117, year: 2026 },
      { number: 117, numberTo: 118, year: 2026 },
    ]
  : [
      { number: 6, year: 2026 },
      { number: 3, numberTo: 4, year: 2026 },
    ];

export function LabelFormatHint() {
  const { t } = useTranslation();
  const { setValue } = useFormContext();
  const [format, counting] = useWatch({
    name: [SettingName.PrintIssueLabelFormat, SettingName.PrintIssueNumbering],
  });
  const preview = previewIssues(counting)
    .map(issue => formatIssueLabel(issue, String(format ?? '')))
    .join(' · ');

  return (
    <Stack
      component="span"
      spacing={1}
      sx={{ mt: 0.5 }}
    >
      <span>{`${t('settingList.printIssueLabelFormatPreview')}: ${preview}`}</span>
      <Stack
        component="span"
        direction="row"
        spacing={1}
        useFlexGap
        sx={{ flexWrap: 'wrap' }}
      >
        {LABEL_FORMAT_PRESETS.map(preset => (
          <Button
            key={preset}
            size="small"
            variant="outlined"
            onClick={() =>
              setValue(SettingName.PrintIssueLabelFormat, preset, {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
          >
            {formatIssueLabel(
              previewIssues(
                preset.includes('{y') ? 'perYear' : 'continuous'
              )[0],
              preset
            )}
          </Button>
        ))}
      </Stack>
    </Stack>
  );
}

function PrintSettingLabel({
  label,
  description,
}: {
  label: string;
  description?: string;
}) {
  return (
    <FormLabel sx={{ mb: 1 }}>
      {label}
      {description ?
        <>
          {' '}
          <InfoTooltip text={description} />
        </>
      : null}
    </FormLabel>
  );
}

function PrintBexioKindsSetting() {
  const { ref, ...field } = useField<unknown>();

  return (
    <FormControl
      ref={ref}
      fullWidth
    >
      <PrintSettingLabel
        label={String(field.label)}
        description={field.description as string | undefined}
      />
      <PrintBexioKindsFields
        value={printBexioKindsOf(field.value)}
        onChange={field.onChange}
        disabled={field.disabled || field.readOnly}
      />
    </FormControl>
  );
}

function PrintExportDefaultsSetting() {
  const { ref, ...field } = useField<unknown>();
  const bexioKinds = useWatch({ name: SettingName.PrintBexioKinds });

  return (
    <FormControl
      ref={ref}
      fullWidth
    >
      <PrintSettingLabel
        label={String(field.label)}
        description={field.description as string | undefined}
      />
      <PrintExportOptionsFields
        value={printExportOptionsOf(field.value)}
        onChange={field.onChange}
        disabled={field.disabled || field.readOnly}
        bexioKinds={printBexioKindsOf(bexioKinds)}
      />
    </FormControl>
  );
}

export const PrintBexioKindsField = fieldComponent<unknown>()(
  PrintBexioKindsSetting
);

export const PrintExportDefaultsField = fieldComponent<unknown>()(
  PrintExportDefaultsSetting
);
