import '@testing-library/jest-dom/vitest';

import type { MockedResponse } from '@apollo/client/testing';
import { screen, waitFor, within } from '@testing-library/react';
import {
  CreateNewsletterMergeFieldDefinitionDocument,
  DeleteNewsletterMergeFieldDefinitionDocument,
  MemberPlanListDocument,
  NewsletterMergeFieldDefinitionsDocument,
  PaymentMethodListDocument,
  UpdateNewsletterMergeFieldDefinitionDocument,
} from '@wepublish/editor/api';
import { renderFormRoutes } from '@wepublish/form/editor/testing';
import {
  type Permission,
  CanGetMailchimpSyncSettings,
  CanUpdateMailchimpSyncSettings,
} from '@wepublish/permissions';
import { type AuthContextState, AuthContext } from '@wepublish/ui/editor';
import type { ReactNode } from 'react';

import { MergeFieldList } from './mergeFieldList';

const definition = (
  id: string,
  tag: string,
  label: string,
  expression: string,
  position: number
) => ({
  __typename: 'NewsletterMergeFieldDefinition' as const,
  id,
  createdAt: '2026-12-01T00:00:00.000Z',
  modifiedAt: '2026-12-01T00:00:00.000Z',
  tag,
  label,
  description: null,
  expression,
  fallback: '',
  position,
});

const firstName = definition('mf-1', 'FNAME', 'Vorname', 'user.firstName', 0);
const abo = definition('mf-2', 'ABO', 'Abo aktiv', 'active_abo', 1);

const listMock = (definitions = [firstName, abo]): MockedResponse => ({
  request: { query: NewsletterMergeFieldDefinitionsDocument, variables: {} },
  result: {
    data: { __typename: 'Query', newsletterMergeFieldDefinitions: definitions },
  },
  maxUsageCount: Number.POSITIVE_INFINITY,
});

const lookups: MockedResponse[] = [
  {
    request: { query: MemberPlanListDocument, variables: { take: 200 } },
    result: {
      data: {
        __typename: 'Query',
        memberPlans: {
          __typename: 'MemberPlanConnection',
          nodes: [],
          totalCount: 0,
          pageInfo: {
            __typename: 'PageInfo',
            hasNextPage: false,
            hasPreviousPage: false,
            startCursor: null,
            endCursor: null,
          },
        },
      },
    },
    maxUsageCount: Number.POSITIVE_INFINITY,
  },
  {
    request: { query: PaymentMethodListDocument, variables: {} },
    result: { data: { __typename: 'Query', paymentMethods: [] } },
    maxUsageCount: Number.POSITIVE_INFINITY,
  },
];

const sent: Record<string, unknown>[] = [];

const mutation = (
  query: MockedResponse['request']['query'],
  field: string,
  result: object = firstName
): MockedResponse => ({
  request: {
    query,
    variables: variables => {
      sent.push(variables);

      return true;
    },
  },
  result: { data: { __typename: 'Mutation', [field]: result } },
  maxUsageCount: Number.POSITIVE_INFINITY,
});

const sessionWith = (permissions: Permission[]): AuthContextState => ({
  session: {
    email: 'editor@example.com',
    sessionToken: 'session-token',
    sessionRoles: [
      {
        __typename: 'UserRole',
        id: 'role',
        name: 'role',
        description: null,
        systemRole: false,
        permissions: permissions.map(granted => ({
          __typename: 'Permission' as const,
          ...granted,
        })),
      },
    ],
  },
});

const editor = sessionWith([
  CanGetMailchimpSyncSettings,
  CanUpdateMailchimpSyncSettings,
]);

const renderAt = (
  route: string,
  mocks: MockedResponse[],
  session: AuthContextState = editor
) => {
  const page = <MergeFieldList />;
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <AuthContext.Provider value={session}>{children}</AuthContext.Provider>
  );

  return renderFormRoutes(
    {
      '/mergefields': page,
      '/mergefields/create': page,
      '/mergefields/edit/:id': page,
    },
    { route, mocks: [...lookups, ...mocks], wrapper: Wrapper }
  );
};

const textbox = (label: string) =>
  screen.getByRole<HTMLInputElement>('textbox', {
    name: new RegExp(`^mergeFields\\.form\\.${label}`),
  });

beforeEach(() => {
  sent.length = 0;
});

describe('MergeFieldList', () => {
  it('lists the definitions in their order, as tags', async () => {
    renderAt('/mergefields', [listMock()]);

    expect(await screen.findByText('*|FNAME|*')).toBeInTheDocument();

    const rows = screen.getAllByRole('row').slice(1);

    expect(within(rows[0]).getByText('Vorname')).toBeInTheDocument();
    expect(within(rows[0]).getByText('user.firstName')).toBeInTheDocument();
    expect(within(rows[1]).getByText('*|ABO|*')).toBeInTheDocument();
  });

  it('creates a definition with its tag in capitals', async () => {
    const { user } = renderAt('/mergefields/create', [
      listMock(),
      mutation(
        CreateNewsletterMergeFieldDefinitionDocument,
        'createNewsletterMergeFieldDefinition'
      ),
    ]);

    await waitFor(() => expect(textbox('tag')).toBeInTheDocument());

    await user.type(textbox('tag'), 'fname');
    await user.type(textbox('label'), 'Vorname');
    await user.type(
      screen.getByPlaceholderText(
        'integrations.mailchimpSyncSettings.mergeFieldExpression'
      ),
      'user.firstName|static:du'
    );
    await user.type(textbox('fallback'), 'Leserin');
    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      input: {
        tag: 'FNAME',
        label: 'Vorname',
        description: null,
        expression: 'user.firstName|static:du',
        fallback: 'Leserin',
      },
    });
  });

  it('refuses a tag Mailchimp would not take', async () => {
    const { user } = renderAt('/mergefields/create', [listMock()]);

    await waitFor(() => expect(textbox('tag')).toBeInTheDocument());

    await user.type(textbox('tag'), '1-ABC');
    await user.type(textbox('label'), 'Kaputt');
    await user.click(screen.getByTestId('saveButton'));

    expect(
      await screen.findAllByText('mergeFields.form.tagInvalid')
    ).not.toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it('changes a definition', async () => {
    const { user } = renderAt('/mergefields/edit/mf-1', [
      listMock(),
      mutation(
        UpdateNewsletterMergeFieldDefinitionDocument,
        'updateNewsletterMergeFieldDefinition'
      ),
    ]);

    await waitFor(() => expect(textbox('label')).toHaveValue('Vorname'));

    await user.clear(textbox('label'));
    await user.type(textbox('label'), 'Vorname der Leserin');
    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      id: 'mf-1',
      input: {
        tag: 'FNAME',
        label: 'Vorname der Leserin',
        description: null,
        expression: 'user.firstName',
        fallback: '',
      },
    });
  });

  it('deletes a definition after a confirmation', async () => {
    const { user } = renderAt('/mergefields', [
      listMock(),
      mutation(
        DeleteNewsletterMergeFieldDefinitionDocument,
        'deleteNewsletterMergeFieldDefinition'
      ),
    ]);

    await screen.findByText('*|FNAME|*');

    await user.click(screen.getAllByRole('button', { name: 'delete' })[0]);
    expect(sent).toHaveLength(0);

    await user.click(await screen.findByRole('button', { name: 'confirm' }));

    await waitFor(() => expect(sent).toEqual([{ id: 'mf-1' }]));
  });

  it('only lists the definitions without the permission to change them', async () => {
    renderAt(
      '/mergefields',
      [listMock()],
      sessionWith([CanGetMailchimpSyncSettings])
    );

    await screen.findByText('*|FNAME|*');

    expect(
      screen.queryByRole('link', { name: 'mergeFields.createNew' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'delete' })
    ).not.toBeInTheDocument();
  });
});
