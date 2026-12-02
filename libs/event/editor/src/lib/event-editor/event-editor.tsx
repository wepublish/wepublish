import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Alert, Badge, Drawer, IconButton } from '@mui/material';
import {
  CreateEventDocument,
  DuplicateEventDocument,
  EditorEventDocument,
  EditorEventFragment,
  EventScheduleType,
  PublishEventDocument,
  RequestEventReviewDocument,
  UnpublishEditorEventDocument,
  UpdateEventContentDocument,
  UpdateEventDocument,
  UpdateEventImageAltTextDocument,
  WithdrawEventReviewDocument,
} from '@wepublish/editor/api';
import {
  editorForm,
  FormErrorSummary,
  LoadState,
  setFieldError,
  type SubmitContext,
} from '@wepublish/form/editor';
import { CanCreateEvent, CanGetEvent } from '@wepublish/permissions';
import {
  createCheckedPermissionComponent,
  DRAWER_WIDTHS,
  EditorHeader,
  EditorHeaderButton,
  EditorTemplate,
  enqueueSnackbar,
  humanizeError,
  PermissionControl,
} from '@wepublish/ui/editor';
import { useEffect, useRef, useState } from 'react';
import { useFormState } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  MdContentCopy,
  MdIntegrationInstructions,
  MdKeyboardBackspace,
  MdSave,
} from 'react-icons/md';
import {
  Link as RouterLink,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';

import { formatEventDateTime } from '../event-list/event-format';
import { eventEditPath } from '../event-list/event-paths';
import { eventFormFields } from '../event-form-fields';
import { EventFormValues, eventSchema } from '../event.schema';
import { VisuallyHidden } from '../visually-hidden';
import { EventBlocksField, EventNameField } from './event-content-fields';
import { eventFormFromEvent } from './event-form-mapping';
import {
  EventMetadataPanel,
  EventMetadataTab,
  isEventMetadataTab,
  METADATA_TITLE_ID,
} from './event-metadata-panel';
import {
  eventEditorState,
  EventPublicationControl,
} from './event-publication-control';
import {
  defaultsAfterSave,
  EventSaveFailure,
  EventSaveGroup,
  saveEvent,
} from './event-save';

const FORM_ID = 'event-editor';

const FIELD_TABS: Record<keyof EventFormValues, EventMetadataTab | null> = {
  name: null,
  blocks: null,
  printDescription: 'general',
  images: 'general',
  status: 'general',
  place: 'general',
  tagIds: 'general',
  audienceId: 'general',
  organization: 'general',
  owner: 'general',
  showInPrint: 'general',
  schedule: 'dates',
  rates: 'pricing',
  specialRate: 'pricing',
  ticketingUrl: 'pricing',
  slug: 'social',
  seoTitle: 'social',
  seoDescription: 'social',
  socialMediaTitle: 'social',
  socialMediaDescription: 'social',
  socialMediaImage: 'social',
};

const lastSavedAt = (event: EditorEventFragment) =>
  [event.modifiedAt, event.latest?.createdAt]
    .filter((date): date is string => !!date)
    .reduce((latest, date) =>
      new Date(date) > new Date(latest) ? date : latest
    );

const firstProblem = (errors: Partial<Record<string, unknown>>) =>
  (Object.keys(FIELD_TABS) as (keyof EventFormValues)[]).find(
    field => errors[field]
  );

const Canvas = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(3)};
  width: 100%;
`;

const PageForm = styled.form`
  display: contents;
`;

const messageOf = (error: unknown) =>
  error instanceof Error ? humanizeError(error) : String(error);

type SaveReport = { saved: EventSaveGroup[]; failed: EventSaveFailure[] };

function SaveFailure({ report }: { report: SaveReport }) {
  const { t } = useTranslation();
  const groups = (list: EventSaveGroup[]) =>
    list.map(group => t(`agenda.editor.saveGroups.${group}`)).join(', ');

  return (
    <Alert severity="error">
      {report.saved.length > 0 && (
        <div>
          {t('agenda.editor.saveResult.saved', {
            groups: groups(report.saved),
          })}
        </div>
      )}
      <div>
        {t('agenda.editor.saveResult.notSaved', {
          groups: groups(report.failed.map(({ group }) => group)),
        })}
      </div>
      <ul>
        {report.failed.map(({ group, message }) => (
          <li key={group}>
            {t(`agenda.editor.saveGroups.${group}`)}: {message}
          </li>
        ))}
      </ul>
      <div>{t('agenda.editor.saveResult.kept')}</div>
    </Alert>
  );
}

export function EventEditorForm({ id }: { id: string | undefined }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const client = useApolloClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [now] = useState(() => new Date());
  const [report, setReport] = useState<SaveReport | null>(null);
  const [busy, setBusy] = useState(false);
  const settle = useRef<((saved: boolean) => void) | null>(null);

  const handle = editorForm.useSchemaForm(eventSchema, {
    defaultValues: async () => {
      if (!id) {
        return {};
      }

      const { data } = await client.query({
        query: EditorEventDocument,
        variables: { id },
      });

      if (!data?.event) {
        throw new Error(t('errors.unexpected'));
      }

      return eventFormFromEvent(data.event);
    },
  });
  const { isDirty, isLoading } = useFormState({ control: handle.form.control });

  const { data } = useQuery(EditorEventDocument, {
    variables: { id: id ?? '' },
    skip: !id,
  });
  const event = data?.event ?? undefined;

  const [createEvent] = useMutation(CreateEventDocument);
  const [updateEvent] = useMutation(UpdateEventDocument, {
    refetchQueries: ['EditorEventOccurrences'],
  });
  const [updateEventContent] = useMutation(UpdateEventContentDocument);
  const [updateImageAltText] = useMutation(UpdateEventImageAltTextDocument);
  const [publishEvent] = useMutation(PublishEventDocument);
  const [unpublishEvent] = useMutation(UnpublishEditorEventDocument);
  const [requestEventReview] = useMutation(RequestEventReviewDocument);
  const [withdrawEventReview] = useMutation(WithdrawEventReviewDocument);
  const [duplicateEvent] = useMutation(DuplicateEventDocument);

  const tabParam = searchParams.get('tab');
  const tab = isEventMetadataTab(tabParam) ? tabParam : null;
  const focus = searchParams.get('focus');
  const readOnly = event?.viewerCan?.update === false;

  const openTab = (next: EventMetadataTab) =>
    setSearchParams(
      params => {
        params.set('tab', next);
        return params;
      },
      { replace: true }
    );

  const closeDrawer = () =>
    setSearchParams(
      params => {
        params.delete('tab');
        params.delete('focus');
        return params;
      },
      { replace: true }
    );

  useEffect(() => {
    if (isLoading || tab !== 'dates' || focus !== 'dateTo') {
      return;
    }

    const timer = setTimeout(() => {
      const scheduleType = handle.form.getValues('schedule.scheduleType');

      if (scheduleType === EventScheduleType.Weekly) {
        handle.form.setFocus('schedule.weekly.dateTo');
      } else if (scheduleType === EventScheduleType.Continuous) {
        handle.form.setFocus('schedule.continuous.dateTo');
      }
    });

    return () => clearTimeout(timer);
  }, [isLoading, tab, focus, handle.form]);

  const finish = (saved: boolean) => {
    settle.current?.(saved);
    settle.current = null;
  };

  const onSubmit = async (
    values: EventFormValues,
    { intent }: SubmitContext
  ) => {
    const defaults = handle.form.formState.defaultValues as EventFormValues;

    setBusy(true);

    const result = await saveEvent({
      id,
      defaults,
      values,
      mutations: {
        createEvent: async (input, content) => {
          const { data } = await createEvent({ variables: { input, content } });

          if (!data) {
            throw new Error(t('errors.unexpected'));
          }

          return data.createEvent.id;
        },
        updateEvent: (eventId, input) =>
          updateEvent({ variables: { id: eventId, input } }),
        updateEventContent: (eventId, input) =>
          updateEventContent({ variables: { id: eventId, input } }),
        updateImageAltText: variables => updateImageAltText({ variables }),
      },
    }).finally(() => setBusy(false));

    if (result.saved.length) {
      handle.form.reset(defaultsAfterSave(defaults, values, result.saved), {
        keepValues: true,
      });
    }

    if (!id && result.id) {
      navigate(eventEditPath(result.id), { replace: true });

      if (result.failed.length) {
        enqueueSnackbar(
          t('agenda.editor.createdWithProblems', {
            problems: result.failed.map(({ message }) => message).join(' · '),
          }),
          { variant: 'warning', autoHideDuration: null }
        );
      } else {
        enqueueSnackbar('', {
          variant: 'success',
          title: t('agenda.editor.created'),
          autoHideDuration: 2000,
        });
      }

      finish(true);

      return;
    }

    if (result.failed.length) {
      setReport(result);
      setFieldError(
        handle.form,
        'root.server',
        'agenda.editor.saveResult.kept'
      );
      finish(false);

      return;
    }

    setReport(null);
    enqueueSnackbar('', {
      variant: 'success',
      title: t('agenda.editor.saved'),
      autoHideDuration: 2000,
    });

    if (intent === 'close') {
      closeDrawer();
    }

    finish(true);
  };

  const showProblems = (errors: Partial<Record<string, unknown>>) => {
    const field = firstProblem(errors);
    const problemTab = field ? FIELD_TABS[field] : null;

    finish(false);

    if (problemTab) {
      openTab(problemTab);
    } else {
      closeDrawer();
      handle.form.setFocus('name');
    }
  };

  const submit = () =>
    new Promise<boolean>(resolve => {
      settle.current = resolve;
      (
        document.getElementById(FORM_ID) as HTMLFormElement | null
      )?.requestSubmit();
    });

  const act = async (run: () => Promise<unknown>, success: string) => {
    if (isDirty && !(await submit())) {
      return;
    }

    setBusy(true);

    try {
      await run();
      enqueueSnackbar('', {
        variant: 'success',
        title: t(success),
        autoHideDuration: 2000,
      });
    } catch (error) {
      enqueueSnackbar(messageOf(error), {
        variant: 'error',
        autoHideDuration: null,
      });
    }

    setBusy(false);
  };

  const duplicate = async () => {
    const discardChanges = isDirty;

    if (
      !id ||
      (discardChanges && !window.confirm(t('unsavedChangesDialog.message')))
    ) {
      return;
    }

    setBusy(true);

    let duplicated: Awaited<ReturnType<typeof duplicateEvent>> | undefined;

    try {
      duplicated = await duplicateEvent({ variables: { id } });
    } catch (error) {
      enqueueSnackbar(messageOf(error), {
        variant: 'error',
        autoHideDuration: null,
      });
    }

    setBusy(false);

    const copy = duplicated?.data?.duplicateEvent;

    if (copy) {
      navigate(eventEditPath(copy.id), { replace: discardChanges });
    }
  };

  const state = eventEditorState(event, now, t, i18n.language);
  const notice = report ? <SaveFailure report={report} /> : null;

  return (
    <editorForm.Form
      form={handle}
      id={FORM_ID}
      as={PageForm}
      disabled={readOnly}
      fields={eventFormFields}
      onSubmit={onSubmit}
      onInvalid={showProblems}
    >
      <EditorTemplate
        navigationChildren={
          <EditorHeader
            state={state.color}
            stateLabel={state.label}
            meta={
              event &&
              t('agenda.editor.lastChanged', {
                date: formatEventDateTime(lastSavedAt(event), i18n.language),
              })
            }
            back={
              <IconButton
                component={RouterLink}
                to="/events"
                title={t('agenda.editor.back')}
                aria-label={t('agenda.editor.back')}
              >
                <MdKeyboardBackspace />
              </IconButton>
            }
            secondaryActions={
              <>
                <EditorHeaderButton
                  variant="text"
                  icon={<MdIntegrationInstructions />}
                  label={t('agenda.editor.metadata')}
                  disabled={isLoading}
                  onClick={() => openTab(tab ?? 'general')}
                />

                {event?.viewerCan?.duplicate === true && (
                  <EditorHeaderButton
                    variant="text"
                    icon={<MdContentCopy />}
                    label={t('agenda.editor.duplicate')}
                    disabled={busy}
                    onClick={duplicate}
                  />
                )}
              </>
            }
            primaryActions={
              <>
                {!id && (
                  <PermissionControl
                    qualifyingPermissions={[CanCreateEvent.id]}
                  >
                    <EditorHeaderButton
                      type="submit"
                      form={FORM_ID}
                      name="intent"
                      value="save"
                      variant="contained"
                      icon={<MdSave />}
                      label={t('create')}
                      collapse={false}
                      disabled={busy || isLoading}
                    />
                  </PermissionControl>
                )}

                {id && !readOnly && (
                  <Badge
                    variant="dot"
                    color="warning"
                    invisible={!isDirty}
                  >
                    <EditorHeaderButton
                      type="submit"
                      form={FORM_ID}
                      name="intent"
                      value="save"
                      variant="outlined"
                      icon={<MdSave />}
                      label={t('save')}
                      collapse="sm"
                      disabled={busy || isLoading}
                    />
                  </Badge>
                )}

                {event && (
                  <EventPublicationControl
                    event={event}
                    now={now}
                    disabled={busy || isLoading}
                    hasChanges={isDirty}
                    onPublish={publishAt =>
                      act(
                        () =>
                          publishEvent({
                            variables: {
                              id: event.id,
                              publishAt: publishAt?.toISOString() ?? null,
                            },
                          }),
                        publishAt ?
                          'agenda.editor.publish.scheduled'
                        : 'agenda.editor.publish.published'
                      )
                    }
                    onUnpublish={() =>
                      act(
                        () => unpublishEvent({ variables: { id: event.id } }),
                        'agenda.editor.unpublish.done'
                      )
                    }
                    onRequestReview={() =>
                      act(
                        () =>
                          requestEventReview({ variables: { id: event.id } }),
                        'agenda.editor.review.requested'
                      )
                    }
                    onWithdrawReview={() =>
                      act(
                        () =>
                          withdrawEventReview({ variables: { id: event.id } }),
                        'agenda.editor.review.withdrawn'
                      )
                    }
                  />
                )}
              </>
            }
          />
        }
      >
        <Canvas>
          <VisuallyHidden as="h1">
            {event ?
              t('agenda.editor.heading', { name: event.latest?.name ?? '' })
            : t('agenda.editor.headingNew')}
          </VisuallyHidden>

          <LoadState />

          {readOnly && (
            <Alert severity="info">
              {t('agenda.editor.readOnly', {
                organization:
                  event?.organization?.name ?? t('agenda.editor.agendaTeam'),
              })}
            </Alert>
          )}

          {notice}

          <FormErrorSummary />

          <EventNameField />

          <EventBlocksField />
        </Canvas>
      </EditorTemplate>

      <Drawer
        anchor="right"
        open={!!tab && !isLoading}
        onClose={closeDrawer}
        slotProps={{
          paper: {
            'aria-labelledby': METADATA_TITLE_ID,
            sx: { width: DRAWER_WIDTHS.md, maxWidth: '100vw' },
          },
        }}
      >
        {tab && (
          <EventMetadataPanel
            tab={tab}
            event={event}
            now={now}
            readOnly={readOnly}
            busy={busy}
            formId={FORM_ID}
            notice={notice}
            onTabChange={openTab}
            onClose={closeDrawer}
          />
        )}
      </Drawer>
    </editorForm.Form>
  );
}

function EventEditorRoute() {
  const { id } = useParams();

  return (
    <EventEditorForm
      key={id ?? 'new'}
      id={id}
    />
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  CanGetEvent.id,
  CanCreateEvent.id,
])(EventEditorRoute);

export { CheckedPermissionComponent as EventEditor };
