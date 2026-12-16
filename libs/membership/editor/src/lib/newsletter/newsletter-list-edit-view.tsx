import styled from '@emotion/styled';
import { useMutation, useQuery } from '@apollo/client/react';
import { Tab, Tabs } from '@mui/material';
import {
  NewsletterListDocument,
  UpdateNewsletterListDocument,
} from '@wepublish/editor/api';
import {
  FormBody,
  FormPageHeader,
  FormRoot,
  useEditForm,
  useQueryLoader,
} from '@wepublish/form/editor';
import {
  PermissionControl,
  useHasPermission,
  useMeasuredHeight,
  useTabPanel,
} from '@wepublish/ui/editor';
import { type CSSProperties, useRef, useState } from 'react';
import { useFormState } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { NewsletterListIdContext } from './newsletter-list-backfill';
import {
  fromNewsletterList,
  newsletterListTitleParams,
  toNewsletterListVariables,
} from './newsletter-list.schema';
import {
  newsletterListView,
  newsletterListViewWithBackfill,
} from './newsletter-list.view';
import {
  readListPermissions,
  readSubscriberPermissions,
  updateSubscriberPermissions,
} from './newsletter-permissions';
import { NewsletterSubscriberList } from './newsletter-subscriber-list';

type NewsletterListTab = 'settings' | 'subscribers';

type TabChoice = {
  tab: NewsletterListTab;
  submitCount: number;
};

const HIDDEN_WHEN_STUCK =
  'var(--wep-page-padding-y, 0px) - max(var(--wep-page-padding-y, 0px) - 16px, 0px)';

export const NewsletterListPage = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
`;

export const NewsletterListPageForm = styled('form')`
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
`;

export const NewsletterListTabs = styled(Tabs)`
  margin-top: ${({ theme }) => theme.spacing(1)};
  border-bottom: 1px solid ${({ theme }) => theme.vars.palette.divider};
`;

export const NewsletterListSubscribers = styled.div`
  padding-top: ${({ theme }) => theme.spacing(3)};
`;

type NewsletterListEditFormProps = {
  listId: string;
};

export const NewsletterListEditForm = ({
  listId,
}: NewsletterListEditFormProps) => {
  const { t } = useTranslation();
  const canGetSubscribers = useHasPermission(readSubscriberPermissions);
  const canUpdateSubscribers = useHasPermission(updateSubscriberPermissions);
  const headerRef = useRef<HTMLDivElement>(null);
  const headerHeight = useMeasuredHeight(headerRef);
  const [choice, setChoice] = useState<TabChoice>({
    tab: 'settings',
    submitCount: 0,
  });

  const load = useQueryLoader(NewsletterListDocument, { id: listId }, data =>
    fromNewsletterList(data.newsletterList)
  );
  const { data: saved } = useQuery(NewsletterListDocument, {
    variables: { id: listId },
    fetchPolicy: 'cache-only',
  });
  const [updateNewsletterList] = useMutation(UpdateNewsletterListDocument);

  const list = useEditForm(
    canUpdateSubscribers ? newsletterListViewWithBackfill : newsletterListView,
    {
      title: 'newsletter.form.editTitle',
      titleParams: newsletterListTitleParams,
      collab: { resource: 'newsletterList', id: listId },
      load,
      save: values =>
        updateNewsletterList({
          variables: { id: listId, ...toNewsletterListVariables(values) },
        }),
    }
  );

  const { errors, submitCount } = useFormState({
    control: list.handle.form.control,
  });
  const failedSinceChoice =
    submitCount > choice.submitCount && Object.keys(errors).length > 0;
  const tab: NewsletterListTab =
    canGetSubscribers && !failedSinceChoice ? choice.tab : 'settings';
  const { tabProps, panelProps } = useTabPanel(tab);
  const settingsPanelProps =
    canGetSubscribers && tab === 'settings' ? panelProps : {};

  return (
    <NewsletterListIdContext.Provider value={listId}>
      <NewsletterListPage
        style={
          {
            '--wep-sticky-top': `calc(${headerHeight}px - ${HIDDEN_WHEN_STUCK})`,
          } as CSSProperties
        }
      >
        <FormRoot
          controller={list}
          as={NewsletterListPageForm}
        >
          <FormPageHeader ref={headerRef} />

          {canGetSubscribers ?
            <NewsletterListTabs
              value={tab}
              onChange={(_event, value: NewsletterListTab) =>
                setChoice({ tab: value, submitCount })
              }
            >
              <Tab
                value="settings"
                label={t('newsletter.tabs.settings')}
                {...tabProps('settings')}
              />
              <Tab
                value="subscribers"
                label={t('newsletter.tabs.subscribers')}
                {...tabProps('subscribers')}
              />
            </NewsletterListTabs>
          : null}

          <div
            {...settingsPanelProps}
            hidden={tab !== 'settings'}
          >
            <FormBody />
          </div>
        </FormRoot>

        {tab === 'subscribers' ?
          <NewsletterListSubscribers {...panelProps}>
            <NewsletterSubscriberList
              listId={listId}
              requiresSubscription={
                saved?.newsletterList.requiresSubscription ?? false
              }
            />
          </NewsletterListSubscribers>
        : null}
      </NewsletterListPage>
    </NewsletterListIdContext.Provider>
  );
};

export const NewsletterListEditView = () => {
  const { id } = useParams();

  return (
    <PermissionControl
      qualifyingPermissions={readListPermissions}
      showRejectionMessage
    >
      {id === undefined ? null : (
        <NewsletterListEditForm
          key={id}
          listId={id}
        />
      )}
    </PermissionControl>
  );
};
