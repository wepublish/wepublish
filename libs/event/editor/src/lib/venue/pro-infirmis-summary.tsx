import { Chip, Link, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { MdOpenInNew } from 'react-icons/md';

const LABEL_KEY: Record<string, string> = {
  fr: 'NameFr',
  it: 'NameIt',
  en: 'NameEn',
};

const labelOf = (pictogram: unknown, language: string) => {
  if (!pictogram || typeof pictogram !== 'object') {
    return null;
  }

  const record = pictogram as Record<string, unknown>;
  const translated = record[LABEL_KEY[language.slice(0, 2)] ?? 'Name'];
  const label = translated || record['Name'];

  return typeof label === 'string' && label ? label : null;
};

export const pictogramLabels = (
  pictograms: unknown,
  language: string
): string[] =>
  Array.isArray(pictograms) ?
    pictograms
      .map(pictogram => labelOf(pictogram, language))
      .filter((label): label is string => !!label)
  : [];

export interface ProInfirmisSummaryProps {
  entryId?: string | null;
  entry?: { detailUrl?: string | null; pictograms?: unknown } | null;
}

export function ProInfirmisSummary({
  entryId,
  entry,
}: ProInfirmisSummaryProps) {
  const { t, i18n } = useTranslation();

  if (!entryId || !entry) {
    return (
      <Typography
        variant="body2"
        color="text.secondary"
      >
        {t(
          entryId ?
            'agenda.venues.proInfirmis.unavailable'
          : 'agenda.venues.proInfirmis.none'
        )}
      </Typography>
    );
  }

  const labels = pictogramLabels(entry.pictograms, i18n.language);

  return (
    <Stack spacing={1.5}>
      <Typography
        variant="body2"
        color="text.secondary"
      >
        {t('agenda.venues.proInfirmis.readOnly')}
      </Typography>

      {labels.length > 0 ?
        <Stack
          direction="row"
          useFlexGap
          component="ul"
          sx={{ flexWrap: 'wrap', gap: 1, listStyle: 'none', p: 0, m: 0 }}
          aria-label={t('agenda.venues.proInfirmis.pictograms')}
        >
          {labels.map(label => (
            <li key={label}>
              <Chip
                size="small"
                variant="outlined"
                label={label}
              />
            </li>
          ))}
        </Stack>
      : <Typography variant="body2">
          {t('agenda.venues.proInfirmis.noPictograms')}
        </Typography>
      }

      {entry.detailUrl && (
        <Link
          href={entry.detailUrl}
          target="_blank"
          rel="noopener noreferrer"
          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
        >
          {t('agenda.venues.proInfirmis.open')}
          <MdOpenInNew aria-hidden />
        </Link>
      )}
    </Stack>
  );
}
