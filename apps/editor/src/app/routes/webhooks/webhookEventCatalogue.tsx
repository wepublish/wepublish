import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Button, Chip, Stack, Typography } from '@mui/material';
import { WebhookEventTypesDocument } from '@wepublish/editor/api';
import { CanGetWebhooks, CanManageWebhooks } from '@wepublish/permissions';
import {
  createCheckedPermissionComponent,
  ListViewActions,
  ListViewContainer,
  ListViewHeader,
  PageTitle,
} from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';
import { MdArrowBack } from 'react-icons/md';
import { Link as RouterLink } from 'react-router-dom';

import { Code } from './webhookDeliveryList';
import { webhookRoutes } from './webhookEndpoint.view';

const Events = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(3)};
  max-width: 880px;
`;

const Event = styled.article`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1)};
`;

function WebhookEventCatalogue() {
  const { t } = useTranslation();
  const { data } = useQuery(WebhookEventTypesDocument);

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          <PageTitle>{t('webhooks.events.title')}</PageTitle>
        </ListViewHeader>

        <ListViewActions>
          <Button
            component={RouterLink}
            to={webhookRoutes.list}
            variant="outlined"
            startIcon={<MdArrowBack />}
          >
            {t('webhooks.deliveries.backToEndpoints')}
          </Button>
        </ListViewActions>
      </ListViewContainer>

      <Events>
        <Typography color="text.secondary">
          {t('webhooks.events.intro')}
        </Typography>

        {(data?.webhookEventTypes ?? []).map(event => (
          <Event key={event.type}>
            <Stack
              direction="row"
              spacing={1}
              sx={{ alignItems: 'center' }}
            >
              <Typography
                variant="h6"
                component="h2"
              >
                {event.type}
              </Typography>

              <Chip
                size="small"
                variant="outlined"
                label={event.permission}
              />

              {!event.permitted && (
                <Chip
                  size="small"
                  color="warning"
                  label={t('webhooks.events.notPermitted')}
                />
              )}
            </Stack>

            <Typography>{event.description}</Typography>
            <Code>{JSON.stringify(event.example, null, 2)}</Code>
          </Event>
        ))}
      </Events>
    </>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  CanGetWebhooks.id,
  CanManageWebhooks.id,
])(WebhookEventCatalogue);

export { CheckedPermissionComponent as WebhookEventCatalogue };
