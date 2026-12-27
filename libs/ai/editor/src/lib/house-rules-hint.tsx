import { useQuery } from '@apollo/client/react';
import { Alert, Button } from '@mui/material';
import { EditorialHouseRulesDocument } from '@wepublish/editor/api';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';

import { editorialAgentRuleRoutes } from './editorial-agent.view';

export type HouseRulesHintProps = {
  proposalCount: number;
};

/** Points to the house rules until they were looked for and decided on. */
export function HouseRulesHint({ proposalCount }: HouseRulesHintProps) {
  const { t } = useTranslation();
  const { data } = useQuery(EditorialHouseRulesDocument);
  const text =
    proposalCount ?
      t('editorialAgent.houseRules.hintProposals', { count: proposalCount })
    : data && !data.editorialHouseRules.latestRun ?
      t('editorialAgent.houseRules.hintNever')
    : null;

  if (!text) {
    return null;
  }

  return (
    <Alert
      severity="info"
      sx={{ marginBottom: 3 }}
      action={
        <Button
          component={RouterLink}
          to={editorialAgentRuleRoutes.list}
          color="inherit"
          size="small"
        >
          {t('editorialAgent.houseRules.hintOpen')}
        </Button>
      }
    >
      {text}
    </Alert>
  );
}
