import {
  AllPermissions,
  CanCreateApiToken,
  CanDeleteGiftCodes,
  CanGetActiveSubscriberFirstNames,
  CanGetAllApiTokens,
  CanGetApiTokens,
  CanGetEditorialAgent,
  CanGetGiftCodes,
  CanRevokeAllApiTokens,
  CanRevokeApiToken,
  CanRunEditorialAgent,
  CanUpdateEditorialAgent,
  CanUpdateGiftCodes,
  EditorPermissions,
} from './permissions';

describe('CanGetActiveSubscriberFirstNames', () => {
  it('is offered to admins, roles and API keys under a stable id', () => {
    expect(AllPermissions.map(({ id }) => id)).toContain(
      'CAN_GET_ACTIVE_SUBSCRIBER_FIRST_NAMES'
    );
  });

  it('is not granted to editors by default', () => {
    expect(CanGetActiveSubscriberFirstNames).toBeDefined();
    expect(EditorPermissions).not.toContain(CanGetActiveSubscriberFirstNames);
  });
});

describe('EditorPermissions', () => {
  it('lets editors manage their own API keys', () => {
    expect(EditorPermissions).toEqual(
      expect.arrayContaining([
        CanCreateApiToken,
        CanGetApiTokens,
        CanRevokeApiToken,
      ])
    );
  });

  it.each([CanGetAllApiTokens, CanRevokeAllApiTokens])(
    'does not let editors reach other users API keys: $id',
    permission => {
      expect(EditorPermissions).not.toContain(permission);
    }
  );

  it.each([CanGetAllApiTokens, CanRevokeAllApiTokens])(
    'keeps $id for admins',
    permission => {
      expect(AllPermissions).toContain(permission);
    }
  );
});

describe('gift code permissions', () => {
  const giftCodePermissions = [
    ['CAN_GET_GIFT_CODES', CanGetGiftCodes],
    ['CAN_UPDATE_GIFT_CODES', CanUpdateGiftCodes],
    ['CAN_DELETE_GIFT_CODES', CanDeleteGiftCodes],
  ] as const;

  it.each(giftCodePermissions)(
    'gives admins and custom roles %s',
    (id, permission) => {
      expect(permission?.id).toBe(id);
      expect(permission?.deprecated).toBe(false);
      expect(AllPermissions).toContain(permission);
    }
  );

  it.each(giftCodePermissions)(
    'keeps %s away from editors',
    (_, permission) => {
      expect(EditorPermissions).not.toContain(permission);
    }
  );
});

describe('editorial assistant permissions', () => {
  const editorialAgentPermissions = [
    ['CAN_GET_EDITORIAL_AGENT', CanGetEditorialAgent],
    ['CAN_UPDATE_EDITORIAL_AGENT', CanUpdateEditorialAgent],
    ['CAN_RUN_EDITORIAL_AGENT', CanRunEditorialAgent],
  ] as const;

  it.each(editorialAgentPermissions)(
    'gives admins and custom roles %s',
    (id, permission) => {
      expect(permission?.id).toBe(id);
      expect(permission?.deprecated).toBe(false);
      expect(AllPermissions).toContain(permission);
    }
  );

  it.each(editorialAgentPermissions)(
    'gives editors %s by default',
    (_, permission) => {
      expect(EditorPermissions).toContain(permission);
    }
  );
});

describe('CanManageMcpClients', () => {
  it('is offered to admins under a stable id', () => {
    expect(AllPermissions.map(({ id }) => id)).toContain(
      'CAN_MANAGE_MCP_CLIENTS'
    );
  });

  it('is kept away from editors', () => {
    expect(
      EditorPermissions.some(({ id }) => id === 'CAN_MANAGE_MCP_CLIENTS')
    ).toBe(false);
  });
});
