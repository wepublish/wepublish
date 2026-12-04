import { OrganizationMemberRole, Prisma } from '@prisma/client';
import {
  AuthSession,
  AuthSessionType,
  UserSession,
} from '@wepublish/authentication/api';
import {
  CanDeleteEvent,
  CanDeleteOrganization,
  CanDeleteOtherOrganizationEvents,
  CanGetEvent,
  CanGetOtherOrganizationEvents,
  CanGetOtherOrganizations,
  CanPublishEvent,
  CanUpdateEvent,
  CanUpdateOrganization,
  CanUpdateOtherOrganizationEvents,
  CanUpdateOtherOrganizations,
} from '@wepublish/permissions';
import {
  canDeleteEvent,
  canManageOrganization,
  canManagePlace,
  canSeeOrganization,
  canModifyEvent,
  canPublishEvent,
  canReachEvent,
  canReadOrganizationSensitiveData,
  editorEventsWhere,
  EventOwnership,
  isEventOwner,
  isOrganizationMember,
  boundOrganizationIdOf,
  mayAssignEventOrganization,
  mayAssignEventOwner,
  mayChangeShowInPrint,
  mayDuplicateEvent,
  mayDeleteOrganization,
  mayManageOrganizationMembers,
  mayMoveEventToOrganization,
  mayReassignEventOwner,
  eventViewerPermissions,
  organizationRoleOf,
  publicEventsWhere,
  reachableEventsWhere,
  mayUpdateAnyOrganization,
  memberOrganizationsWhere,
  organizationIdsOf,
  organizationViewerPermissions,
  placeViewerPermissions,
  selectablePlacesWhere,
  userIdOf,
  visibleOrganizationsWhere,
  visiblePlacesWhere,
} from './event-scope';

const user = (
  organizationIds: string[],
  ...permissionIDs: string[]
): AuthSession =>
  ({
    type: AuthSessionType.User,
    id: 'session-1',
    token: 'token',
    user: { id: 'user-1' },
    roles: [{ id: 'role', permissionIDs }],
    organizationIds,
    organizationRoles: Object.fromEntries(
      organizationIds.map(id => [id, OrganizationMemberRole.Member])
    ),
    createdAt: new Date(),
    expiresAt: new Date(),
  }) as AuthSession;

const withRole = (
  role: OrganizationMemberRole,
  session: AuthSession
): AuthSession => {
  switch (session.type) {
    case AuthSessionType.User:
      return {
        ...session,
        organizationRoles: Object.fromEntries(
          session.organizationIds.map(id => [id, role])
        ),
      };

    case AuthSessionType.ApiToken:
      return { ...session, organizationRole: role };

    default:
      return session;
  }
};

const admin = (session: AuthSession) =>
  withRole(OrganizationMemberRole.Admin, session);
const owner = (session: AuthSession) =>
  withRole(OrganizationMemberRole.Owner, session);

const peer = (...permissionIDs: string[]): AuthSession => ({
  type: AuthSessionType.Token,
  id: 'peer-1',
  name: 'Peer',
  token: 'token',
  roles: [{ id: 'peer', permissionIDs } as any],
});

const apiKey = (...permissions: string[]): AuthSession => ({
  type: AuthSessionType.ApiToken,
  id: 'key-1',
  name: 'Partner app',
  token: 'token',
  permissions,
  organizationId: null,
  organizationRole: null,
  createdBy: { id: 'key-creator', email: 'key-creator@example.test' },
});

const organizationKey = (
  organizationId: string,
  ...permissions: string[]
): AuthSession => ({
  type: AuthSessionType.ApiToken,
  id: 'key-2',
  name: 'Venue app',
  token: 'token',
  permissions,
  organizationId,
  organizationRole: OrganizationMemberRole.Member,
  createdBy: { id: 'key-creator', email: 'key-creator@example.test' },
});

const creatorKey = (
  creatorId: string,
  organizationId: string | null,
  ...permissions: string[]
): AuthSession => ({
  type: AuthSessionType.ApiToken,
  id: 'key-3',
  name: 'Personal import',
  token: 'token',
  permissions,
  organizationId,
  organizationRole: organizationId && OrganizationMemberRole.Member,
  createdBy: { id: creatorId, email: `${creatorId}@example.test` },
});

describe('organizationRoleOf', () => {
  it('is the role a user holds in that organisation', () => {
    expect(organizationRoleOf(user(['a']), 'a')).toBe(
      OrganizationMemberRole.Member
    );
    expect(organizationRoleOf(admin(user(['a'])), 'a')).toBe(
      OrganizationMemberRole.Admin
    );
    expect(organizationRoleOf(owner(user(['a'])), 'a')).toBe(
      OrganizationMemberRole.Owner
    );
  });

  it('is nothing outside the organisation', () => {
    expect(organizationRoleOf(owner(user(['a'])), 'b')).toBeNull();
    expect(organizationRoleOf(owner(user(['a'])), null)).toBeNull();
    expect(organizationRoleOf(undefined, 'a')).toBeNull();
    expect(organizationRoleOf(peer(CanUpdateOtherOrganizations.id), 'a')).toBe(
      null
    );
  });

  it('is member for a session cached before roles existed', () => {
    const cached = { ...user(['a']), organizationRoles: undefined } as any;

    expect(organizationRoleOf(cached, 'a')).toBe(OrganizationMemberRole.Member);
  });

  it("is a bound key's role in its own organisation only", () => {
    expect(organizationRoleOf(admin(organizationKey('a')), 'a')).toBe(
      OrganizationMemberRole.Admin
    );
    expect(organizationRoleOf(admin(organizationKey('a')), 'b')).toBeNull();
    expect(organizationRoleOf(apiKey(), 'a')).toBeNull();
  });
});

describe('organizationIdsOf', () => {
  it('is the organisations of a user', () => {
    expect(organizationIdsOf(user(['a', 'b']))).toEqual(['a', 'b']);
  });

  it('is empty for a peer, a platform api key and nobody', () => {
    expect(organizationIdsOf(peer())).toEqual([]);
    expect(organizationIdsOf(apiKey())).toEqual([]);
    expect(organizationIdsOf(null)).toEqual([]);
    expect(organizationIdsOf(undefined)).toEqual([]);
  });

  it('is the organisation an api key is bound to', () => {
    expect(organizationIdsOf(organizationKey('a'))).toEqual(['a']);
  });
});

describe('userIdOf', () => {
  it('is the signed-in user', () => {
    expect(userIdOf(user(['a']))).toBe('user-1');
  });

  it('is the creator of an api key, bound or not', () => {
    expect(userIdOf(creatorKey('user-7', null))).toBe('user-7');
    expect(userIdOf(creatorKey('user-7', 'a'))).toBe('user-7');
  });

  it('is nobody for a peer or no session', () => {
    expect(userIdOf(peer())).toBeNull();
    expect(userIdOf(undefined)).toBeNull();
  });
});

describe('isEventOwner', () => {
  const owned = (organizationId: string | null): EventOwnership => ({
    organizationId,
    ownerId: 'user-7',
  });

  it('treats a platform key as its creator', () => {
    expect(isEventOwner(creatorKey('user-7', null), owned(null))).toBe(true);
    expect(isEventOwner(creatorKey('user-8', null), owned(null))).toBe(false);
  });

  it('owns only events without organisation, as an organisation holds its own (D99)', () => {
    expect(isEventOwner(as('user-7', ['a']), owned('a'))).toBe(false);
    expect(isEventOwner(as('user-7', []), owned('a'))).toBe(false);
    expect(isEventOwner(creatorKey('user-7', null), owned('a'))).toBe(false);
    expect(isEventOwner(as('user-7', []), owned(null))).toBe(true);
  });

  it('never makes a bound key an owner', () => {
    expect(isEventOwner(creatorKey('user-7', 'a'), owned('a'))).toBe(false);
    expect(isEventOwner(creatorKey('user-7', 'a'), owned('b'))).toBe(false);
    expect(isEventOwner(creatorKey('user-7', 'a'), owned(null))).toBe(false);
  });
});

describe('isOrganizationMember', () => {
  it('is true for a member only', () => {
    expect(isOrganizationMember(user(['a']), 'a')).toBe(true);
    expect(isOrganizationMember(user(['a']), 'b')).toBe(false);
  });

  it('is false without an organisation', () => {
    expect(isOrganizationMember(user(['a']), null)).toBe(false);
    expect(isOrganizationMember(user(['a']), undefined)).toBe(false);
  });

  it('is false for a platform api key, which belongs to no organisation', () => {
    expect(
      isOrganizationMember(apiKey(CanUpdateOtherOrganizations.id), 'a')
    ).toBe(false);
  });

  it('is true for an api key of that organisation only', () => {
    expect(isOrganizationMember(organizationKey('a'), 'a')).toBe(true);
    expect(isOrganizationMember(organizationKey('a'), 'b')).toBe(false);
  });
});

describe('mayUpdateAnyOrganization', () => {
  it('is CAN_UPDATE_OTHER_ORGANIZATIONS for users, peers and platform keys', () => {
    expect(
      mayUpdateAnyOrganization(user([], CanUpdateOtherOrganizations.id))
    ).toBe(true);
    expect(mayUpdateAnyOrganization(peer(CanUpdateOtherOrganizations.id))).toBe(
      true
    );
    expect(
      mayUpdateAnyOrganization(apiKey(CanUpdateOtherOrganizations.id))
    ).toBe(true);
    expect(mayUpdateAnyOrganization(user([]))).toBe(false);
    expect(mayUpdateAnyOrganization(undefined)).toBe(false);
  });

  it('is never true for an api key bound to an organisation', () => {
    expect(
      mayUpdateAnyOrganization(
        organizationKey('a', CanUpdateOtherOrganizations.id)
      )
    ).toBe(false);
  });
});

describe('visibleOrganizationsWhere', () => {
  it('shows anonymous callers the enabled organisations', () => {
    expect(visibleOrganizationsWhere(undefined)).toEqual({ enabled: true });
    expect(visibleOrganizationsWhere(null)).toEqual({ enabled: true });
  });

  it('shows a user without organisations the enabled ones', () => {
    expect(visibleOrganizationsWhere(user([]))).toEqual({ enabled: true });
  });

  it('also shows members their own, even when disabled', () => {
    expect(visibleOrganizationsWhere(user(['a']))).toEqual({
      OR: [{ enabled: true }, { id: { in: ['a'] } }],
    });
  });

  it('shows everything to whoever may update any organisation', () => {
    expect(
      visibleOrganizationsWhere(user([], CanUpdateOtherOrganizations.id))
    ).toEqual({});
    expect(
      visibleOrganizationsWhere(apiKey(CanUpdateOtherOrganizations.id))
    ).toEqual({});
    expect(
      visibleOrganizationsWhere(peer(CanUpdateOtherOrganizations.id))
    ).toEqual({});
  });

  it('shows everything to whoever may read any organisation', () => {
    expect(
      visibleOrganizationsWhere(user([], CanGetOtherOrganizations.id))
    ).toEqual({});
    expect(
      visibleOrganizationsWhere(apiKey(CanGetOtherOrganizations.id))
    ).toEqual({});
  });

  it('shows an api key without that permission the enabled ones', () => {
    expect(visibleOrganizationsWhere(apiKey())).toEqual({ enabled: true });
  });

  it('shows an api key of an organisation that one too, even when disabled', () => {
    expect(visibleOrganizationsWhere(organizationKey('a'))).toEqual({
      OR: [{ enabled: true }, { id: { in: ['a'] } }],
    });
  });

  it('keeps an api key of an organisation to it even with a cross-organisation permission', () => {
    expect(
      visibleOrganizationsWhere(
        organizationKey(
          'a',
          CanGetOtherOrganizations.id,
          CanUpdateOtherOrganizations.id
        )
      )
    ).toEqual({ OR: [{ enabled: true }, { id: { in: ['a'] } }] });
  });
});

describe('canReadOrganizationSensitiveData', () => {
  it('lets members read their own organisation only', () => {
    expect(canReadOrganizationSensitiveData(user(['a']), 'a')).toBe(true);
    expect(canReadOrganizationSensitiveData(user(['a']), 'b')).toBe(false);
  });

  it('lets whoever may read any organisation read it', () => {
    expect(
      canReadOrganizationSensitiveData(
        user([], CanGetOtherOrganizations.id),
        'a'
      )
    ).toBe(true);
    expect(
      canReadOrganizationSensitiveData(apiKey(CanGetOtherOrganizations.id), 'a')
    ).toBe(true);
    expect(
      canReadOrganizationSensitiveData(peer(CanGetOtherOrganizations.id), 'a')
    ).toBe(true);
  });

  it('lets whoever may update any organisation read it, as the update returns it anyway', () => {
    expect(
      canReadOrganizationSensitiveData(
        user([], CanUpdateOtherOrganizations.id),
        'a'
      )
    ).toBe(true);
    expect(
      canReadOrganizationSensitiveData(
        apiKey(CanUpdateOtherOrganizations.id),
        'a'
      )
    ).toBe(true);
  });

  it('refuses an api key without a cross-organisation permission', () => {
    expect(canReadOrganizationSensitiveData(apiKey(), 'a')).toBe(false);
    expect(
      canReadOrganizationSensitiveData(apiKey(CanUpdateOrganization.id), 'a')
    ).toBe(false);
    expect(
      canReadOrganizationSensitiveData(
        apiKey(CanGetOtherOrganizationEvents.id),
        'a'
      )
    ).toBe(false);
  });

  it('lets an api key read its own organisation only, whatever its scopes', () => {
    expect(canReadOrganizationSensitiveData(organizationKey('a'), 'a')).toBe(
      true
    );
    expect(
      canReadOrganizationSensitiveData(
        organizationKey('a', CanGetOtherOrganizations.id),
        'b'
      )
    ).toBe(false);
  });

  it('refuses anonymous callers and a missing organisation', () => {
    expect(canReadOrganizationSensitiveData(undefined, 'a')).toBe(false);
    expect(canReadOrganizationSensitiveData(null, 'a')).toBe(false);
    expect(canReadOrganizationSensitiveData(user(['a']), undefined)).toBe(
      false
    );
  });
});

describe('memberOrganizationsWhere', () => {
  it('matches the organisations of a member', () => {
    expect(memberOrganizationsWhere(user(['a']))).toEqual({
      id: { in: ['a'] },
    });
  });

  it('matches nothing for anonymous callers and platform api keys', () => {
    expect(memberOrganizationsWhere(undefined)).toEqual({ id: { in: [] } });
    expect(
      memberOrganizationsWhere(apiKey(CanUpdateOtherOrganizations.id))
    ).toEqual({ id: { in: [] } });
  });

  it('matches the organisation of an api key bound to one', () => {
    expect(memberOrganizationsWhere(organizationKey('a'))).toEqual({
      id: { in: ['a'] },
    });
  });
});

describe('canManageOrganization', () => {
  it('lets admins and owners manage their organisation', () => {
    expect(canManageOrganization(admin(user(['a'])), 'a')).toBe(true);
    expect(canManageOrganization(owner(user(['a'])), 'a')).toBe(true);
    expect(canManageOrganization(admin(user(['a'])), 'b')).toBe(false);
  });

  it('refuses a plain member (D99)', () => {
    expect(canManageOrganization(user(['a']), 'a')).toBe(false);
  });

  it('lets whoever may update any organisation manage it', () => {
    expect(
      canManageOrganization(user([], CanUpdateOtherOrganizations.id), 'a')
    ).toBe(true);
    expect(
      canManageOrganization(apiKey(CanUpdateOtherOrganizations.id), 'a')
    ).toBe(true);
  });

  it('does not let an api key manage organisations through CAN_UPDATE_ORGANIZATION alone', () => {
    expect(canManageOrganization(apiKey(CanUpdateOrganization.id), 'a')).toBe(
      false
    );
  });

  it('does not let anonymous callers manage anything', () => {
    expect(canManageOrganization(undefined, 'a')).toBe(false);
  });

  it('lets an api key manage its own organisation, with its creator‘s role there, and no other', () => {
    expect(canManageOrganization(admin(organizationKey('a')), 'a')).toBe(true);
    expect(canManageOrganization(organizationKey('a'), 'a')).toBe(false);
    expect(
      canManageOrganization(
        admin(organizationKey('a', CanUpdateOtherOrganizations.id)),
        'b'
      )
    ).toBe(false);
  });
});

describe('mayDeleteOrganization', () => {
  it.each([
    ['an owner', owner(user(['a'])), true],
    ['an admin', admin(user(['a'])), false],
    ['a member', user(['a']), false],
    ['an owner of another organisation', owner(user(['b'])), false],
    ['an api key of an owner', owner(organizationKey('a')), true],
    ['an api key of an admin', admin(organizationKey('a')), false],
    [
      'whoever may update any organisation',
      user([], CanUpdateOtherOrganizations.id),
      true,
    ],
    ['nobody', undefined, false],
  ] as const)('%s', (_name, session, expected) => {
    expect(mayDeleteOrganization(session, 'a')).toBe(expected);
  });
});

describe('mayManageOrganizationMembers', () => {
  it.each([
    [
      'an owner with CAN_UPDATE_ORGANIZATION',
      owner(user(['a'], CanUpdateOrganization.id)),
      true,
    ],
    ['an owner without it', owner(user(['a'])), false],
    ['an admin with it', admin(user(['a'], CanUpdateOrganization.id)), false],
    ['a member with it', user(['a'], CanUpdateOrganization.id), false],
    [
      'an owner of another organisation',
      owner(user(['b'], CanUpdateOrganization.id)),
      false,
    ],
    [
      'an api key of an owner, which never hands out rights',
      owner(organizationKey('a', CanUpdateOrganization.id)),
      false,
    ],
    [
      'whoever may update any organisation',
      user([], CanUpdateOtherOrganizations.id),
      true,
    ],
    [
      'a platform key that may update any organisation',
      apiKey(CanUpdateOtherOrganizations.id),
      true,
    ],
    ['nobody', undefined, false],
  ] as const)('%s', (_name, session, expected) => {
    expect(mayManageOrganizationMembers(session, 'a')).toBe(expected);
  });
});

const as = (
  userId: string,
  organizationIds: string[],
  ...permissionIDs: string[]
): AuthSession => {
  const session = user(organizationIds, ...permissionIDs) as UserSession;

  return { ...session, user: { ...session.user, id: userId } };
};

const submitter = 'user-submitter';
const somebodyElse = 'user-somebody-else';

const sessions: Record<string, AuthSession | null | undefined> = {
  anonymous: undefined,
  'no session': null,
  'the submitter, without organisation': as(submitter, []),
  'the submitter, in an unrelated organisation': as(submitter, ['x']),
  'the submitter, holding CAN_PUBLISH_EVENT': as(
    submitter,
    [],
    CanPublishEvent.id
  ),
  'a stranger without organisation': as('user-stranger', []),
  'a stranger holding CAN_PUBLISH_EVENT': as(
    'user-stranger',
    [],
    CanPublishEvent.id
  ),
  'a member of the organising body': as('user-member', ['a']),
  'an admin of the organising body': admin(as('user-admin', ['a'])),
  'the submitter, an admin of the organising body': admin(as(submitter, ['a'])),
  "a member of the venue's organisation": as('user-venue', ['v']),
  'a cross-organisation reader': as(
    'user-reader',
    [],
    CanGetOtherOrganizationEvents.id
  ),
  'a cross-organisation editor': as(
    'user-editor',
    [],
    CanUpdateOtherOrganizationEvents.id
  ),
  'a peer': peer(),
  'a peer with CAN_UPDATE_OTHER_ORGANIZATION_EVENTS': peer(
    CanUpdateOtherOrganizationEvents.id
  ),
  'an api key': apiKey(),
  'an api key with CAN_UPDATE_OTHER_ORGANIZATION_EVENTS': apiKey(
    CanUpdateOtherOrganizationEvents.id
  ),
  'an api key with CAN_GET_OTHER_ORGANIZATION_EVENTS': apiKey(
    CanGetOtherOrganizationEvents.id
  ),
  'an api key of the organising body': organizationKey('a'),
  'an api key of an admin of the organising body': admin(organizationKey('a')),
  "an api key of the venue's organisation": organizationKey('v'),
  'an api key of an unrelated organisation': organizationKey('x'),
  'an api key of the organising body with every cross-organisation permission':
    organizationKey(
      'a',
      CanGetOtherOrganizationEvents.id,
      CanUpdateOtherOrganizationEvents.id
    ),
  'an api key of an unrelated organisation with every cross-organisation permission':
    organizationKey(
      'x',
      CanGetOtherOrganizationEvents.id,
      CanUpdateOtherOrganizationEvents.id
    ),
  "the submitter's api key": creatorKey(submitter, null),
  "the submitter's api key of the organising body": creatorKey(submitter, 'a'),
  "the submitter's api key of an unrelated organisation": creatorKey(
    submitter,
    'x'
  ),
};

const events: Record<string, EventOwnership> = {
  "the submitter's orphan": {
    organizationId: null,
    ownerId: submitter,
    place: null,
  },
  "somebody else's orphan": {
    organizationId: null,
    ownerId: somebodyElse,
    place: null,
  },
  'an orphan without owner': {
    organizationId: null,
    ownerId: null,
    place: null,
  },
  "the submitter's event at a venue": {
    organizationId: 'a',
    ownerId: submitter,
    place: { organizationId: 'v' },
  },
  "somebody else's event at a venue": {
    organizationId: 'a',
    ownerId: somebodyElse,
    place: { organizationId: 'v' },
  },
};

const eventNames = Object.keys(events);

const matches = (
  where: Prisma.EventWhereInput,
  event: EventOwnership
): boolean => {
  if (
    where.OR &&
    !(where.OR as Prisma.EventWhereInput[]).some(branch =>
      matches(branch, event)
    )
  ) {
    return false;
  }

  if (where.organizationId === null && event.organizationId != null) {
    return false;
  }

  if (where.organizationId) {
    const { in: ids } = where.organizationId as { in: string[] };

    if (event.organizationId == null || !ids.includes(event.organizationId)) {
      return false;
    }
  }

  if (where.place) {
    const { organizationId } = where.place as {
      organizationId: { in: string[] };
    };
    const venue = event.place?.organizationId;

    if (venue == null || !organizationId.in.includes(venue)) {
      return false;
    }
  }

  if (where.ownerId !== undefined && event.ownerId !== where.ownerId) {
    return false;
  }

  return true;
};

const allowed = (...names: string[]) =>
  Object.fromEntries(eventNames.map(name => [name, names.includes(name)]));
const none = allowed();
const all = allowed(...eventNames);
const own = ["the submitter's orphan"] as const;
const organised = [
  "the submitter's event at a venue",
  "somebody else's event at a venue",
] as const;

describe('editorEventsWhere', () => {
  it('shows anonymous callers nothing', () => {
    expect(editorEventsWhere(undefined)).toEqual({
      organizationId: { in: [] },
    });
    expect(editorEventsWhere(null)).toEqual({
      organizationId: { in: [] },
    });
  });

  it('shows members the events of their organisations and the ones they own without organisation', () => {
    expect(editorEventsWhere(user(['a']))).toEqual({
      OR: [
        { organizationId: { in: ['a'] } },
        { ownerId: 'user-1', organizationId: null },
      ],
    });
  });

  it('shows a user without organisation the events they own without organisation', () => {
    expect(editorEventsWhere(user([]))).toEqual({
      OR: [
        { organizationId: { in: [] } },
        { ownerId: 'user-1', organizationId: null },
      ],
    });
  });

  it('shows everything with CAN_GET_OTHER_ORGANIZATION_EVENTS', () => {
    expect(
      editorEventsWhere(user([], CanGetOtherOrganizationEvents.id))
    ).toEqual({});
    expect(editorEventsWhere(apiKey(CanGetOtherOrganizationEvents.id))).toEqual(
      {}
    );
  });

  it('shows an api key of an organisation that organisation‘s events, and never more', () => {
    expect(editorEventsWhere(organizationKey('a'))).toEqual({
      organizationId: { in: ['a'] },
    });
    expect(
      editorEventsWhere(organizationKey('a', CanGetOtherOrganizationEvents.id))
    ).toEqual({ organizationId: { in: ['a'] } });
  });

  it('shows a platform api key the events of its creator without organisation', () => {
    expect(editorEventsWhere(apiKey())).toEqual({
      OR: [
        { organizationId: { in: [] } },
        { ownerId: 'key-creator', organizationId: null },
      ],
    });
  });

  it('shows a peer without it nothing, as it owns no events', () => {
    expect(editorEventsWhere(peer())).toEqual({
      organizationId: { in: [] },
    });
  });

  it.each([
    ['anonymous', none],
    ['no session', none],
    ['the submitter, without organisation', allowed(...own)],
    ['the submitter, in an unrelated organisation', allowed(...own)],
    ['the submitter, holding CAN_PUBLISH_EVENT', allowed(...own)],
    ['a stranger without organisation', none],
    ['a stranger holding CAN_PUBLISH_EVENT', none],
    ['a member of the organising body', allowed(...organised)],
    ['an admin of the organising body', allowed(...organised)],
    [
      'the submitter, an admin of the organising body',
      allowed(...own, ...organised),
    ],
    ["a member of the venue's organisation", none],
    ['a cross-organisation reader', all],
    ['a cross-organisation editor', none],
    ['a peer', none],
    ['a peer with CAN_UPDATE_OTHER_ORGANIZATION_EVENTS', none],
    ['an api key', none],
    ['an api key with CAN_UPDATE_OTHER_ORGANIZATION_EVENTS', none],
    ['an api key with CAN_GET_OTHER_ORGANIZATION_EVENTS', all],
    ['an api key of the organising body', allowed(...organised)],
    ["an api key of the venue's organisation", none],
    ['an api key of an unrelated organisation', none],
    [
      'an api key of the organising body with every cross-organisation permission',
      allowed(...organised),
    ],
    [
      'an api key of an unrelated organisation with every cross-organisation permission',
      none,
    ],
    ["the submitter's api key", allowed(...own)],
    ["the submitter's api key of the organising body", allowed(...organised)],
    ["the submitter's api key of an unrelated organisation", none],
  ])('lists for %s', (sessionName, expected) => {
    const where = editorEventsWhere(sessions[sessionName]);

    expect(
      Object.fromEntries(
        eventNames.map(name => [name, matches(where, events[name])])
      )
    ).toEqual(expected);
  });
});

describe('canModifyEvent', () => {
  const event = (
    organizationId: string | null,
    placeOrganizationId?: string | null,
    ownerId: string | null = null
  ): EventOwnership => ({
    organizationId,
    ownerId,
    place:
      placeOrganizationId === undefined ? null : (
        { organizationId: placeOrganizationId }
      ),
  });

  it('lets members of the organising body modify it', () => {
    expect(canModifyEvent(user(['a']), event('a'))).toBe(true);
  });

  it("lets members of the venue's organisation modify it", () => {
    expect(canModifyEvent(user(['v']), event('a', 'v'))).toBe(true);
  });

  it('refuses everyone else', () => {
    expect(canModifyEvent(user(['x']), event('a', 'v'))).toBe(false);
    expect(canModifyEvent(user(['x']), event('a', null))).toBe(false);
  });

  it('refuses members on an event without organisation or venue', () => {
    expect(canModifyEvent(user(['a']), event(null))).toBe(false);
  });

  it("still lets the venue's organisation modify an event without organisation", () => {
    expect(canModifyEvent(user(['v']), event(null, 'v'))).toBe(true);
  });

  it('lets the owner modify their event without organisation', () => {
    expect(canModifyEvent(user([]), event(null, undefined, 'user-1'))).toBe(
      true
    );
  });

  it('takes an organisation event away from an owner who left it (D99)', () => {
    expect(canModifyEvent(user([]), event('a', 'v', 'user-1'))).toBe(false);
  });

  it("does not let an api key of an organisation modify another organisation's event, whatever its scopes", () => {
    expect(
      canModifyEvent(
        organizationKey('x', CanUpdateOtherOrganizationEvents.id),
        event('a', 'v')
      )
    ).toBe(false);
  });

  it("does not let a token whose id equals the owner's modify it", () => {
    expect(canModifyEvent(apiKey(), event(null, undefined, 'key-1'))).toBe(
      false
    );
    expect(canModifyEvent(peer(), event(null, undefined, 'peer-1'))).toBe(
      false
    );
  });

  it('lets CAN_UPDATE_OTHER_ORGANIZATION_EVENTS modify any event', () => {
    expect(
      canModifyEvent(user([], CanUpdateOtherOrganizationEvents.id), event('a'))
    ).toBe(true);
    expect(
      canModifyEvent(apiKey(CanUpdateOtherOrganizationEvents.id), event('a'))
    ).toBe(true);
  });

  it('does not turn reading other organisations into modifying them', () => {
    expect(
      canModifyEvent(user([], CanGetOtherOrganizationEvents.id), event('a'))
    ).toBe(false);
  });

  it('refuses an api key without the permission and anonymous callers', () => {
    expect(canModifyEvent(apiKey(), event('a'))).toBe(false);
    expect(canModifyEvent(undefined, event('a'))).toBe(false);
  });

  it('lists the organising body only but lets the venue modify, on purpose', () => {
    const venueMember = user(['v']);
    const venueEvent = event('a', 'v');

    expect(canModifyEvent(venueMember, venueEvent)).toBe(true);
    expect(matches(editorEventsWhere(venueMember), venueEvent)).toBe(false);
  });

  it.each([
    ['anonymous', none],
    ['no session', none],
    ['the submitter, without organisation', allowed(...own)],
    ['the submitter, in an unrelated organisation', allowed(...own)],
    ['the submitter, holding CAN_PUBLISH_EVENT', allowed(...own)],
    ['a stranger without organisation', none],
    ['a stranger holding CAN_PUBLISH_EVENT', none],
    ['a member of the organising body', allowed(...organised)],
    ['an admin of the organising body', allowed(...organised)],
    ["a member of the venue's organisation", allowed(...organised)],
    ['a cross-organisation reader', none],
    ['a cross-organisation editor', all],
    ['a peer', none],
    ['a peer with CAN_UPDATE_OTHER_ORGANIZATION_EVENTS', all],
    ['an api key', none],
    ['an api key with CAN_UPDATE_OTHER_ORGANIZATION_EVENTS', all],
    ['an api key with CAN_GET_OTHER_ORGANIZATION_EVENTS', none],
    ['an api key of the organising body', allowed(...organised)],
    ["an api key of the venue's organisation", allowed(...organised)],
    ['an api key of an unrelated organisation', none],
    [
      'an api key of the organising body with every cross-organisation permission',
      allowed(...organised),
    ],
    [
      'an api key of an unrelated organisation with every cross-organisation permission',
      none,
    ],
  ])('lets %s modify', (sessionName, expected) => {
    expect(
      Object.fromEntries(
        eventNames.map(name => [
          name,
          canModifyEvent(sessions[sessionName], events[name]),
        ])
      )
    ).toEqual(expected);
  });

  it.each(['draft', 'review requested', 'pending', 'published', 'validated'])(
    'keeps the owner in once the event is %s, and gives a non-owner nothing from it',
    state => {
      const ownEvent: EventOwnership & { state: string } = {
        ...events["the submitter's orphan"],
        state,
      };

      expect(
        canModifyEvent(
          sessions['the submitter, without organisation'],
          ownEvent
        )
      ).toBe(true);
      expect(
        canModifyEvent(sessions['a stranger without organisation'], ownEvent)
      ).toBe(false);
    }
  );
});

describe('publicEventsWhere', () => {
  it('matches the events with a published revision', () => {
    expect(publicEventsWhere()).toEqual({ published: { isNot: null } });
  });
});

describe('reachableEventsWhere', () => {
  it.each([
    ['anonymous', none],
    ['the submitter, without organisation', allowed(...own)],
    ['a stranger without organisation', none],
    ['a member of the organising body', allowed(...organised)],
    ["a member of the venue's organisation", allowed(...organised)],
    ['a cross-organisation reader', all],
    ['a cross-organisation editor', all],
    ['a peer', none],
    ['an api key', none],
    ['an api key with CAN_GET_OTHER_ORGANIZATION_EVENTS', all],
    ["an api key of the venue's organisation", allowed(...organised)],
    [
      'an api key of an unrelated organisation with every cross-organisation permission',
      none,
    ],
    ["the submitter's api key", allowed(...own)],
    ["the submitter's api key of the organising body", allowed(...organised)],
    ["the submitter's api key of an unrelated organisation", none],
  ])('lets %s open', (sessionName, expected) => {
    const where = reachableEventsWhere(sessions[sessionName]);

    expect(
      Object.fromEntries(
        eventNames.map(name => [name, matches(where, events[name])])
      )
    ).toEqual(expected);
  });

  it('opens whatever the list shows or canModifyEvent accepts, and nothing else', () => {
    for (const session of Object.values(sessions)) {
      for (const event of Object.values(events)) {
        expect(matches(reachableEventsWhere(session), event)).toBe(
          matches(editorEventsWhere(session), event) ||
            canModifyEvent(session, event)
        );
      }
    }
  });
});

describe('canPublishEvent', () => {
  const publishing: Record<string, AuthSession | null | undefined> = {
    anonymous: undefined,
    'the owner without CAN_PUBLISH_EVENT': as(submitter, []),
    'the owner with CAN_PUBLISH_EVENT': as(submitter, [], CanPublishEvent.id),
    'a member without CAN_PUBLISH_EVENT': as('user-member', ['a']),
    'a member with CAN_PUBLISH_EVENT': as(
      'user-member',
      ['a'],
      CanPublishEvent.id
    ),
    'an admin without CAN_PUBLISH_EVENT': admin(as('user-admin', ['a'])),
    'an admin with CAN_PUBLISH_EVENT': admin(
      as('user-admin', ['a'], CanPublishEvent.id)
    ),
    'an owner with CAN_PUBLISH_EVENT': owner(
      as('user-owner', ['a'], CanPublishEvent.id)
    ),
    'the owner, now a member of the organising body, with CAN_PUBLISH_EVENT':
      as(submitter, ['a'], CanPublishEvent.id),
    'a venue member with CAN_PUBLISH_EVENT': as(
      'user-venue',
      ['v'],
      CanPublishEvent.id
    ),
    'a validator': as(
      'user-validator',
      [],
      CanPublishEvent.id,
      CanUpdateOtherOrganizationEvents.id
    ),
    'a peer validator': peer(
      CanPublishEvent.id,
      CanUpdateOtherOrganizationEvents.id
    ),
    'a platform key validator': apiKey(
      CanPublishEvent.id,
      CanUpdateOtherOrganizationEvents.id
    ),
    'a key of the organising body with CAN_PUBLISH_EVENT': organizationKey(
      'a',
      CanPublishEvent.id
    ),
    "an admin's key of the organising body with CAN_PUBLISH_EVENT": admin(
      organizationKey('a', CanPublishEvent.id)
    ),
    "a key of the venue's organisation with every permission": organizationKey(
      'v',
      CanPublishEvent.id,
      CanUpdateOtherOrganizationEvents.id
    ),
    "the owner's platform key with CAN_PUBLISH_EVENT": creatorKey(
      submitter,
      null,
      CanPublishEvent.id
    ),
    "the owner's platform key without CAN_PUBLISH_EVENT": creatorKey(
      submitter,
      null
    ),
  };

  it.each([
    ['anonymous', none],
    ['the owner without CAN_PUBLISH_EVENT', none],
    ['the owner with CAN_PUBLISH_EVENT', allowed("the submitter's orphan")],
    ['a member without CAN_PUBLISH_EVENT', none],
    ['a member with CAN_PUBLISH_EVENT', none],
    ['an admin without CAN_PUBLISH_EVENT', none],
    ['an admin with CAN_PUBLISH_EVENT', allowed(...organised)],
    ['an owner with CAN_PUBLISH_EVENT', allowed(...organised)],
    [
      'the owner, now a member of the organising body, with CAN_PUBLISH_EVENT',
      allowed("the submitter's orphan"),
    ],
    ['a venue member with CAN_PUBLISH_EVENT', none],
    ['a validator', all],
    ['a peer validator', all],
    ['a platform key validator', all],
    ['a key of the organising body with CAN_PUBLISH_EVENT', none],
    [
      "an admin's key of the organising body with CAN_PUBLISH_EVENT",
      allowed(...organised),
    ],
    ["a key of the venue's organisation with every permission", none],
    [
      "the owner's platform key with CAN_PUBLISH_EVENT",
      allowed("the submitter's orphan"),
    ],
    ["the owner's platform key without CAN_PUBLISH_EVENT", none],
  ])('lets %s publish', (sessionName, expected) => {
    expect(
      Object.fromEntries(
        eventNames.map(name => [
          name,
          canPublishEvent(publishing[sessionName], events[name]),
        ])
      )
    ).toEqual(expected);
  });
});

describe('canDeleteEvent', () => {
  const deleting: Record<string, AuthSession | null | undefined> = {
    ...sessions,
    'a cross-organisation deleter': as(
      'user-deleter',
      [],
      CanDeleteOtherOrganizationEvents.id
    ),
    'a peer with CAN_DELETE_OTHER_ORGANIZATION_EVENTS': peer(
      CanDeleteOtherOrganizationEvents.id
    ),
    'a platform key with CAN_DELETE_OTHER_ORGANIZATION_EVENTS': apiKey(
      CanDeleteOtherOrganizationEvents.id
    ),
    'a key of an unrelated organisation with CAN_DELETE_OTHER_ORGANIZATION_EVENTS':
      organizationKey('x', CanDeleteOtherOrganizationEvents.id),
  };

  it.each([
    ['anonymous', none],
    ['the submitter, without organisation', none],
    ['a member of the organising body', none],
    ['an admin of the organising body', allowed(...organised)],
    ["a member of the venue's organisation", none],
    ['a cross-organisation editor', none],
    ['a cross-organisation deleter', all],
    ['a peer', none],
    ['a peer with CAN_DELETE_OTHER_ORGANIZATION_EVENTS', all],
    ['a platform key with CAN_DELETE_OTHER_ORGANIZATION_EVENTS', all],
    ['an api key of the organising body', none],
    ['an api key of an admin of the organising body', allowed(...organised)],
    ["an api key of the venue's organisation", none],
    [
      'a key of an unrelated organisation with CAN_DELETE_OTHER_ORGANIZATION_EVENTS',
      none,
    ],
  ])('lets %s delete', (sessionName, expected) => {
    expect(
      Object.fromEntries(
        eventNames.map(name => [
          name,
          canDeleteEvent(deleting[sessionName], events[name]),
        ])
      )
    ).toEqual(expected);
  });
});

describe('mayAssignEventOrganization', () => {
  it('lets members assign their own organisation and nobody else', () => {
    expect(mayAssignEventOrganization(user(['a']), 'a')).toBe(true);
    expect(mayAssignEventOrganization(user(['a']), 'b')).toBe(false);
    expect(mayAssignEventOrganization(user([]), 'a')).toBe(false);
  });

  it('lets anybody leave the organisation empty', () => {
    expect(mayAssignEventOrganization(user([]), null)).toBe(true);
  });

  it('lets CAN_UPDATE_OTHER_ORGANIZATION_EVENTS assign any organisation', () => {
    expect(
      mayAssignEventOrganization(
        user([], CanUpdateOtherOrganizationEvents.id),
        'b'
      )
    ).toBe(true);
    expect(
      mayAssignEventOrganization(
        apiKey(CanUpdateOtherOrganizationEvents.id),
        'b'
      )
    ).toBe(true);
  });

  it('keeps an api key of an organisation to it, whatever its scopes', () => {
    expect(mayAssignEventOrganization(organizationKey('a'), 'a')).toBe(true);
    expect(
      mayAssignEventOrganization(
        organizationKey('a', CanUpdateOtherOrganizationEvents.id),
        'b'
      )
    ).toBe(false);
  });
});

describe('mayDuplicateEvent', () => {
  const event = (
    organizationId: string | null,
    placeOrganizationId: string | null = null,
    ownerId: string | null = null
  ): EventOwnership => ({
    organizationId,
    ownerId,
    place: { organizationId: placeOrganizationId },
  });

  it("lets a member of the event's organisation copy it", () => {
    expect(mayDuplicateEvent(user(['a']), event('a', 'v'))).toBe(true);
  });

  it("refuses a member of the venue's organisation (D57)", () => {
    expect(mayDuplicateEvent(user(['v']), event('a', 'v'))).toBe(false);
  });

  it("refuses a member of the venue's organisation an event without organisation (D57)", () => {
    expect(mayDuplicateEvent(user(['v']), event(null, 'v'))).toBe(false);
    expect(
      mayDuplicateEvent(organizationKey('v', 'any'), event(null, 'v'))
    ).toBe(false);
  });

  it('lets the owner copy their event without organisation', () => {
    expect(mayDuplicateEvent(user([]), event(null, 'v', 'user-1'))).toBe(true);
  });

  it('refuses an owner who left the organisation of their event', () => {
    expect(mayDuplicateEvent(user([]), event('a', null, 'user-1'))).toBe(false);
  });

  it('lets CAN_UPDATE_OTHER_ORGANIZATION_EVENTS copy any event', () => {
    const agendaAdmin = user([], CanUpdateOtherOrganizationEvents.id);

    expect(mayDuplicateEvent(agendaAdmin, event('a', 'v'))).toBe(true);
    expect(mayDuplicateEvent(agendaAdmin, event(null, 'v'))).toBe(true);
  });

  it('refuses everyone else', () => {
    expect(mayDuplicateEvent(user(['x']), event('a', 'v'))).toBe(false);
    expect(mayDuplicateEvent(undefined, event(null))).toBe(false);
  });
});

describe('mayChangeShowInPrint', () => {
  it("lets anyone change it on a partner organisation's event", () => {
    expect(mayChangeShowInPrint(user(['a']), { partner: true })).toBe(true);
    expect(mayChangeShowInPrint(organizationKey('a'), { partner: true })).toBe(
      true
    );
  });

  it('refuses it for an organisation that is not a partner, or no organisation', () => {
    expect(mayChangeShowInPrint(user(['a']), { partner: false })).toBe(false);
    expect(mayChangeShowInPrint(user(['a']), null)).toBe(false);
  });

  it('lets CAN_UPDATE_OTHER_ORGANIZATION_EVENTS change it on any event', () => {
    const agendaAdmin = user([], CanUpdateOtherOrganizationEvents.id);

    expect(mayChangeShowInPrint(agendaAdmin, { partner: false })).toBe(true);
    expect(mayChangeShowInPrint(agendaAdmin, null)).toBe(true);
  });

  it('refuses a bound key, whatever its scopes, outside a partner', () => {
    expect(
      mayChangeShowInPrint(
        organizationKey('a', CanUpdateOtherOrganizationEvents.id),
        { partner: false }
      )
    ).toBe(false);
  });
});

describe('mayAssignEventOwner', () => {
  it('lets a user make themselves the owner', () => {
    expect(mayAssignEventOwner(user([]), 'user-1')).toBe(true);
  });

  it('refuses handing the event to somebody else, or to nobody', () => {
    expect(mayAssignEventOwner(user(['a']), 'user-2')).toBe(false);
    expect(mayAssignEventOwner(user(['a']), null)).toBe(false);
    expect(mayAssignEventOwner(apiKey(), 'user-2')).toBe(false);
  });

  it('lets CAN_UPDATE_OTHER_ORGANIZATION_EVENTS assign any owner', () => {
    expect(
      mayAssignEventOwner(user([], CanUpdateOtherOrganizationEvents.id), null)
    ).toBe(true);
    expect(
      mayAssignEventOwner(
        user([], CanUpdateOtherOrganizationEvents.id),
        'user-2'
      )
    ).toBe(true);
  });

  it('lets an api key make its creator the owner, and nobody else', () => {
    expect(mayAssignEventOwner(creatorKey('user-7', null), 'user-7')).toBe(
      true
    );
    expect(mayAssignEventOwner(creatorKey('user-7', null), 'user-8')).toBe(
      false
    );
  });

  it('never lets an api key of an organisation assign an owner', () => {
    expect(
      mayAssignEventOwner(
        organizationKey('a', CanUpdateOtherOrganizationEvents.id),
        'user-2'
      )
    ).toBe(false);
  });
});

describe('mayMoveEventToOrganization', () => {
  const organised: EventOwnership = {
    organizationId: 'a',
    ownerId: 'user-1',
    place: { organizationId: 'v' },
  };
  const orphan: EventOwnership = {
    organizationId: null,
    ownerId: 'user-1',
    place: null,
  };

  it('lets a member move the event to another organisation of theirs', () => {
    expect(mayMoveEventToOrganization(user(['a', 'b']), organised, 'b')).toBe(
      true
    );
  });

  it('refuses moving it into an organisation the actor does not belong to', () => {
    expect(mayMoveEventToOrganization(user(['a']), organised, 'b')).toBe(false);
  });

  it("refuses the venue's organisation adopting the event", () => {
    expect(
      mayMoveEventToOrganization(as('user-v', ['v']), organised, 'v')
    ).toBe(false);
  });

  it('lets the owner of an orphan put it into their organisation, and nowhere else', () => {
    expect(mayMoveEventToOrganization(user(['b']), orphan, 'b')).toBe(true);
    expect(mayMoveEventToOrganization(user([]), orphan, 'b')).toBe(false);
  });

  it('refuses an owner moving an organisation event they are not a member of', () => {
    expect(mayMoveEventToOrganization(user([]), organised, null)).toBe(false);
  });

  it('refuses a member who does not own the event taking it out of every organisation', () => {
    expect(
      mayMoveEventToOrganization(as('user-2', ['a']), organised, null)
    ).toBe(false);
  });

  it('refuses even the member who created the event taking it out of every organisation (D99)', () => {
    expect(mayMoveEventToOrganization(user(['a']), organised, null)).toBe(
      false
    );
    expect(
      mayMoveEventToOrganization(owner(user(['a'])), organised, null)
    ).toBe(false);
  });

  it('lets CAN_UPDATE_OTHER_ORGANIZATION_EVENTS move anything anywhere', () => {
    expect(
      mayMoveEventToOrganization(
        user([], CanUpdateOtherOrganizationEvents.id),
        organised,
        'b'
      )
    ).toBe(true);
  });

  it('keeps an api key of an organisation inside it', () => {
    expect(
      mayMoveEventToOrganization(
        organizationKey('a', CanUpdateOtherOrganizationEvents.id),
        organised,
        'b'
      )
    ).toBe(false);
  });

  it('never lets an organisation key take an event out of every organisation', () => {
    expect(
      mayMoveEventToOrganization(creatorKey('user-2', 'a'), organised, null)
    ).toBe(false);
    expect(
      mayMoveEventToOrganization(organizationKey('a'), organised, null)
    ).toBe(false);
    expect(
      mayMoveEventToOrganization(creatorKey('user-1', 'a'), organised, null)
    ).toBe(false);
  });

  it('lets a platform key put its creator‘s orphan nowhere but where it already is', () => {
    expect(
      mayMoveEventToOrganization(creatorKey('user-1', null), orphan, null)
    ).toBe(true);
    expect(
      mayMoveEventToOrganization(creatorKey('user-1', null), orphan, 'b')
    ).toBe(false);
  });
});

describe('mayReassignEventOwner', () => {
  it('is CAN_UPDATE_OTHER_ORGANIZATION_EVENTS only, even for taking an event over', () => {
    expect(mayReassignEventOwner(user(['a']))).toBe(false);
    expect(
      mayReassignEventOwner(user([], CanUpdateOtherOrganizationEvents.id))
    ).toBe(true);
    expect(
      mayReassignEventOwner(
        organizationKey('a', CanUpdateOtherOrganizationEvents.id)
      )
    ).toBe(false);
  });
});

describe('boundOrganizationIdOf', () => {
  it('is the organisation of a bound api key, and nothing for anyone else', () => {
    expect(boundOrganizationIdOf(organizationKey('a'))).toBe('a');
    expect(boundOrganizationIdOf(apiKey())).toBeNull();
    expect(boundOrganizationIdOf(user(['a']))).toBeNull();
    expect(boundOrganizationIdOf(undefined)).toBeNull();
  });
});

describe('visiblePlacesWhere', () => {
  it.each([
    ['nobody', undefined, { enabled: true }],
    ['a user without membership', user([]), { enabled: true }],
    ['a peer', peer(), { enabled: true }],
    ['a platform key', apiKey(), { enabled: true }],
    [
      'a member',
      user(['a']),
      { OR: [{ enabled: true }, { organizationId: { in: ['a'] } }] },
    ],
    [
      'a bound key, whatever its scopes',
      organizationKey('a', CanGetOtherOrganizations.id),
      { OR: [{ enabled: true }, { organizationId: { in: ['a'] } }] },
    ],
    ['CAN_GET_OTHER_ORGANIZATIONS', user([], CanGetOtherOrganizations.id), {}],
    [
      'CAN_UPDATE_OTHER_ORGANIZATIONS',
      user([], CanUpdateOtherOrganizations.id),
      {},
    ],
    [
      'a peer with CAN_GET_OTHER_ORGANIZATIONS',
      peer(CanGetOtherOrganizations.id),
      {},
    ],
    [
      'a platform key with CAN_GET_OTHER_ORGANIZATIONS',
      apiKey(CanGetOtherOrganizations.id),
      {},
    ],
  ] as const)('%s', (_name, session, where) => {
    expect(visiblePlacesWhere(session)).toEqual(where);
  });
});

describe('selectablePlacesWhere', () => {
  it.each([
    ['nobody', undefined, { enabled: true, private: false }],
    ['a user without membership', user([]), { enabled: true, private: false }],
    ['a peer', peer(), { enabled: true, private: false }],
    [
      'a platform key without cross-organisation scopes',
      apiKey(CanGetOtherOrganizations.id),
      { enabled: true, private: false },
    ],
    [
      'a member, who also picks the private places of their organisation',
      user(['a']),
      {
        enabled: true,
        OR: [{ private: false }, { organizationId: { in: ['a'] } }],
      },
    ],
    [
      'a bound key with cross-organisation scopes',
      organizationKey('a', CanUpdateOtherOrganizationEvents.id),
      {
        enabled: true,
        OR: [{ private: false }, { organizationId: { in: ['a'] } }],
      },
    ],
    [
      'CAN_UPDATE_OTHER_ORGANIZATION_EVENTS, who files events at any enabled place',
      user([], CanUpdateOtherOrganizationEvents.id),
      { enabled: true },
    ],
    [
      'a platform key with CAN_UPDATE_OTHER_ORGANIZATION_EVENTS',
      apiKey(CanUpdateOtherOrganizationEvents.id),
      { enabled: true },
    ],
  ] as const)('%s', (_name, session, where) => {
    expect(selectablePlacesWhere(session)).toEqual(where);
  });
});

describe('canManagePlace', () => {
  it.each([
    ['nobody', undefined, 'a', false],
    ['an admin of the place organisation', admin(user(['a'])), 'a', true],
    ['an owner of the place organisation', owner(user(['a'])), 'a', true],
    ['a plain member of the place organisation', user(['a']), 'a', false],
    ['an admin of another organisation', admin(user(['b'])), 'a', false],
    [
      'a bound key of an admin of the place organisation',
      admin(organizationKey('a')),
      'a',
      true,
    ],
    [
      'a bound key of a member of the place organisation',
      organizationKey('a'),
      'a',
      false,
    ],
    [
      'a bound key of another organisation, whatever its scopes',
      organizationKey('b', CanUpdateOtherOrganizations.id),
      'a',
      false,
    ],
    ['a peer', peer(), 'a', false],
    ['a platform key', apiKey(), 'a', false],
    [
      'CAN_UPDATE_OTHER_ORGANIZATIONS',
      user([], CanUpdateOtherOrganizations.id),
      'a',
      true,
    ],
    [
      'a peer with CAN_UPDATE_OTHER_ORGANIZATIONS',
      peer(CanUpdateOtherOrganizations.id),
      'a',
      true,
    ],
    [
      'CAN_GET_OTHER_ORGANIZATIONS, which only reads',
      user([], CanGetOtherOrganizations.id),
      'a',
      false,
    ],
    [
      'an admin, for a place without organisation',
      admin(user(['a'])),
      null,
      false,
    ],
    [
      'a bound key, for a place without organisation',
      admin(organizationKey('a')),
      null,
      false,
    ],
    [
      'CAN_UPDATE_OTHER_ORGANIZATIONS, for a place without organisation',
      user([], CanUpdateOtherOrganizations.id),
      null,
      true,
    ],
  ] as const)('%s', (_name, session, organizationId, allowed) => {
    expect(canManagePlace(session, organizationId)).toBe(allowed);
  });
});

describe('canSeeOrganization', () => {
  const enabled = { id: 'a', enabled: true };
  const disabled = { id: 'a', enabled: false };

  it('shows an enabled organisation to everybody', () => {
    expect(canSeeOrganization(undefined, enabled)).toBe(true);
    expect(canSeeOrganization(peer(), enabled)).toBe(true);
  });

  it.each([
    ['nobody', undefined, false],
    ['a peer', peer(), false],
    ['a member of another organisation', user(['b']), false],
    ['a member', user(['a']), true],
    ['a bound key of the organisation', organizationKey('a'), true],
    [
      'a bound key of another organisation, whatever its scopes',
      organizationKey('b', CanGetOtherOrganizations.id),
      false,
    ],
    [
      'CAN_GET_OTHER_ORGANIZATIONS',
      user([], CanGetOtherOrganizations.id),
      true,
    ],
  ] as const)('a disabled organisation: %s', (_name, session, visible) => {
    expect(canSeeOrganization(session, disabled)).toBe(visible);
  });
});

describe('canReachEvent', () => {
  it('agrees with reachableEventsWhere for every caller and event', () => {
    for (const session of Object.values(sessions)) {
      for (const event of Object.values(events)) {
        expect(canReachEvent(session, event)).toBe(
          matches(reachableEventsWhere(session), event)
        );
      }
    }
  });

  it('refuses a member of another organisation, even with CAN_GET_EVENT', () => {
    expect(
      canReachEvent(
        as('user-b', ['b'], CanGetEvent.id),
        events["somebody else's event at a venue"]
      )
    ).toBe(false);
  });
});

describe('organizationViewerPermissions', () => {
  const none = {
    update: false,
    updatePrivileged: false,
    delete: false,
    manageMembers: false,
  };

  it.each<[string, AuthSession | undefined, typeof none]>([
    ['an anonymous caller', undefined, none],
    ['a member without organisation permissions', user(['org-a']), none],
    [
      'a member with every organisation permission',
      user(['org-a'], CanUpdateOrganization.id, CanDeleteOrganization.id),
      none,
    ],
    [
      'an admin with CAN_UPDATE_ORGANIZATION',
      admin(user(['org-a'], CanUpdateOrganization.id)),
      { ...none, update: true },
    ],
    [
      'an admin who also holds CAN_DELETE_ORGANIZATION',
      admin(
        user(['org-a'], CanUpdateOrganization.id, CanDeleteOrganization.id)
      ),
      { ...none, update: true },
    ],
    [
      'an owner with every organisation permission',
      owner(
        user(['org-a'], CanUpdateOrganization.id, CanDeleteOrganization.id)
      ),
      { ...none, update: true, delete: true, manageMembers: true },
    ],
    ['an owner without organisation permissions', owner(user(['org-a'])), none],
    [
      'a non-member with CAN_UPDATE_ORGANIZATION',
      user(['org-b'], CanUpdateOrganization.id, CanDeleteOrganization.id),
      none,
    ],
    [
      'a reader of every organisation',
      user([], CanGetOtherOrganizations.id),
      none,
    ],
    [
      'a holder of CAN_UPDATE_OTHER_ORGANIZATIONS alone',
      user([], CanUpdateOtherOrganizations.id),
      { ...none, manageMembers: true },
    ],
    [
      'a cross-organisation editor',
      user(
        [],
        CanUpdateOrganization.id,
        CanDeleteOrganization.id,
        CanUpdateOtherOrganizations.id
      ),
      {
        update: true,
        updatePrivileged: true,
        delete: true,
        manageMembers: true,
      },
    ],
    [
      'an api key of an admin of the organisation',
      admin(organizationKey('org-a', CanUpdateOrganization.id)),
      { ...none, update: true },
    ],
    [
      'an api key of an owner of the organisation',
      owner(
        organizationKey(
          'org-a',
          CanUpdateOrganization.id,
          CanDeleteOrganization.id
        )
      ),
      { ...none, update: true, delete: true },
    ],
    [
      'an api key of another organisation',
      admin(organizationKey('org-b', CanUpdateOrganization.id)),
      none,
    ],
  ])('answers for %s', (_, session, expected) => {
    expect(organizationViewerPermissions(session, 'org-a')).toEqual(expected);
  });
});

describe('placeViewerPermissions', () => {
  const none = { update: false, updatePrivileged: false, delete: false };
  const both = { update: true, updatePrivileged: false, delete: true };
  const all = { update: true, updatePrivileged: true, delete: true };

  it.each<[string, AuthSession | undefined, string | null, typeof none]>([
    ['an anonymous caller', undefined, 'org-a', none],
    [
      'an admin with CAN_UPDATE_ORGANIZATION',
      admin(user(['org-a'], CanUpdateOrganization.id)),
      'org-a',
      both,
    ],
    [
      'a plain member with CAN_UPDATE_ORGANIZATION',
      user(['org-a'], CanUpdateOrganization.id),
      'org-a',
      none,
    ],
    ['an admin without it', admin(user(['org-a'])), 'org-a', none],
    [
      'a non-member',
      admin(user(['org-b'], CanUpdateOrganization.id)),
      'org-a',
      none,
    ],
    [
      'an admin, for a place without organisation',
      admin(user(['org-a'], CanUpdateOrganization.id)),
      null,
      none,
    ],
    [
      'a cross-organisation editor',
      user([], CanUpdateOrganization.id, CanUpdateOtherOrganizations.id),
      'org-a',
      all,
    ],
    [
      'a cross-organisation editor, for a place without organisation',
      user([], CanUpdateOrganization.id, CanUpdateOtherOrganizations.id),
      null,
      all,
    ],
    [
      'a holder of CAN_UPDATE_OTHER_ORGANIZATIONS alone',
      user([], CanUpdateOtherOrganizations.id),
      'org-a',
      none,
    ],
    [
      'an api key of an admin of the organisation',
      admin(organizationKey('org-a', CanUpdateOrganization.id)),
      'org-a',
      both,
    ],
  ])('answers for %s', (_, session, organizationId, expected) => {
    expect(placeViewerPermissions(session, { organizationId })).toEqual(
      expected
    );
  });
});

describe('eventViewerPermissions', () => {
  const organisationEvent: EventOwnership = {
    organizationId: 'a',
    ownerId: 'user-1',
    place: null,
  };
  const eventPermissions = [
    CanUpdateEvent.id,
    CanPublishEvent.id,
    CanDeleteEvent.id,
  ];

  it('offers a member review instead of publishing', () => {
    expect(
      eventViewerPermissions(
        user(['a'], ...eventPermissions),
        organisationEvent,
        true
      )
    ).toMatchObject({
      update: true,
      publish: false,
      delete: false,
      requestReview: true,
    });
  });

  it('offers an admin publishing instead of review', () => {
    expect(
      eventViewerPermissions(
        admin(user(['a'], ...eventPermissions)),
        organisationEvent,
        true
      )
    ).toMatchObject({
      update: true,
      publish: true,
      delete: true,
      requestReview: false,
    });
  });
});
