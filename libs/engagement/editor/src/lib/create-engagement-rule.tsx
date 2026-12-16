import styled from '@emotion/styled';
import { Stack } from '@mui/material';
import {
  CanCreateEngagementRule,
  CanUpdateEngagementRule,
} from '@wepublish/permissions';
import {
  createCheckedPermissionComponent,
  IconButtonTooltip,
  Link,
  ListViewContainer,
  ListViewHeader,
  PageTitle,
} from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdChevronLeft } from 'react-icons/md';
import { useSearchParams } from 'react-router-dom';
import { EngagementPresetCards } from './engagement-preset-cards';
import { ENGAGEMENT_PATH } from './engagement-rule-list';
import {
  CopyRuleForm,
  EngagementRuleCreateForm,
} from './engagement-rule-create-form';
import { ENGAGEMENT_PRESETS } from './presets';

const BackLink = styled(Link)`
  display: flex;
`;

/** `?preset=growNewsletter` skips the cards, e.g. from the command palette. */
const presetFrom = (value: string | null) =>
  value && Object.prototype.hasOwnProperty.call(ENGAGEMENT_PRESETS, value) ?
    (value as keyof typeof ENGAGEMENT_PRESETS)
  : undefined;

function CreateEngagementRule() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const copyOf = searchParams.get('copyOf');
  const [preset, setPreset] = useState(() =>
    presetFrom(searchParams.get('preset'))
  );

  if (copyOf) {
    return <CopyRuleForm id={copyOf} />;
  }

  if (preset) {
    return (
      <EngagementRuleCreateForm
        key={preset}
        values={ENGAGEMENT_PRESETS[preset]()}
      />
    );
  }

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          {/* Like the back link of `SingleViewTitle` on the other pages. */}
          <Stack
            direction="row"
            sx={{ alignItems: 'center' }}
          >
            <IconButtonTooltip caption={t('back')}>
              <BackLink
                to={ENGAGEMENT_PATH}
                aria-label={t('back')}
              >
                <MdChevronLeft size={32} />
              </BackLink>
            </IconButtonTooltip>

            <PageTitle>{t('engagement.create.title')}</PageTitle>
          </Stack>
        </ListViewHeader>
      </ListViewContainer>

      <EngagementPresetCards onPick={setPreset} />
    </>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  CanCreateEngagementRule.id,
  CanUpdateEngagementRule.id,
])(CreateEngagementRule);
export { CheckedPermissionComponent as CreateEngagementRule };
