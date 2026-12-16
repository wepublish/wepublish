import {
  DocumentNode,
  FieldNode,
  Kind,
  OperationDefinitionNode,
} from 'graphql';

import {
  CreateSessionDocument,
  CreateSessionWithJwtDocument,
  CreateSessionWithWepublishLoginDocument,
  ImpersonateUserDocument,
} from './gql/graphql';

const sessionFields = (document: DocumentNode) => {
  const operation = document.definitions.find(
    (definition): definition is OperationDefinitionNode =>
      definition.kind === Kind.OPERATION_DEFINITION
  );
  const [session] = (operation?.selectionSet.selections ?? []) as FieldNode[];

  return (session?.selectionSet?.selections ?? []).map(
    selection => (selection as FieldNode).name.value
  );
};

describe('session mutations', () => {
  it.each([
    ['CreateSession', CreateSessionDocument],
    ['CreateSessionWithJWT', CreateSessionWithJwtDocument],
    [
      'CreateSessionWithWepublishLogin',
      CreateSessionWithWepublishLoginDocument,
    ],
    ['ImpersonateUser', ImpersonateUserDocument],
  ])(
    '%s returns when the session was created and when it expires',
    (_, document) => {
      expect(sessionFields(document)).toEqual(
        expect.arrayContaining(['token', 'createdAt', 'expiresAt'])
      );
    }
  );
});
