import { ForbiddenException } from '@nestjs/common';
import { AuthSession, AuthSessionType } from '@wepublish/authentication/api';
import {
  CanGetArticle,
  CanGetEditorialAgent,
  CanUpdateEditorialAgent,
} from '@wepublish/permissions';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
import type { Mock } from 'vitest';

import { EditorialAgentService } from './editorial-agent.service';
import { HouseRuleResolver } from './house-rule.resolver';
import { HouseRuleRunService } from './house-rule-run.service';
import { DEFAULT_HOUSE_RULE_AGENT } from './house-rules';

const session = (...permissionIDs: string[]) =>
  ({
    type: AuthSessionType.User,
    user: { id: 'user-1' },
    roles: [{ id: 'role-1', permissionIDs }],
  }) as unknown as AuthSession;

const permissionsOn = (method: string) =>
  Reflect.getMetadata(
    PERMISSIONS_METADATA_KEY,
    (HouseRuleResolver.prototype as unknown as Record<string, unknown>)[
      method
    ] as object
  );

describe('HouseRuleResolver', () => {
  let agents: Record<string, Mock>;
  let runs: Record<string, Mock>;
  let resolver: HouseRuleResolver;

  beforeEach(() => {
    agents = {
      getHouseRuleAgent: vi.fn().mockResolvedValue({ id: 'agent-2' }),
      updateHouseRuleAgent: vi.fn().mockResolvedValue({ id: 'agent-2' }),
    };
    runs = {
      latest: vi.fn().mockResolvedValue(null),
      estimate: vi.fn().mockResolvedValue({ articleCount: 3 }),
      start: vi.fn().mockResolvedValue({ id: 'run-1' }),
      stop: vi.fn().mockResolvedValue({ id: 'run-1' }),
      resume: vi.fn().mockResolvedValue({ id: 'run-1' }),
    };
    resolver = new HouseRuleResolver(
      agents as unknown as EditorialAgentService,
      runs as unknown as HouseRuleRunService
    );
  });

  it('is read by whoever may see or edit the assistant', () => {
    expect(permissionsOn('editorialHouseRules')).toEqual([
      CanGetEditorialAgent,
      CanUpdateEditorialAgent,
    ]);
  });

  it.each([
    'editorialHouseRuleEstimate',
    'updateEditorialHouseRules',
    'startEditorialHouseRuleRun',
    'stopEditorialHouseRuleRun',
    'resumeEditorialHouseRuleRun',
  ])('keeps %s for those who may edit the assistant', method => {
    expect(permissionsOn(method)).toEqual([CanUpdateEditorialAgent]);
  });

  it('knows the shipped prompt and the latest pass', async () => {
    expect(resolver.defaultPrompt()).toBe(DEFAULT_HOUSE_RULE_AGENT.prompt);
    await expect(resolver.latestRun()).resolves.toBeNull();
  });

  it('reads the archive in the name of the caller', async () => {
    const caller = session(CanUpdateEditorialAgent.id, CanGetArticle.id);

    await resolver.startEditorialHouseRuleRun(caller);
    await resolver.resumeEditorialHouseRuleRun('run-1', caller);
    await resolver.stopEditorialHouseRuleRun('run-1');

    expect(runs['start']).toHaveBeenCalledWith({
      userId: 'user-1',
      apiTokenId: null,
    });
    expect(runs['resume']).toHaveBeenCalledWith('run-1');
    expect(runs['stop']).toHaveBeenCalledWith('run-1');
  });

  it('reads no articles for someone who may not', async () => {
    const caller = session(CanUpdateEditorialAgent.id);

    await expect(resolver.startEditorialHouseRuleRun(caller)).rejects.toThrow(
      ForbiddenException
    );
    await expect(
      resolver.resumeEditorialHouseRuleRun('run-1', caller)
    ).rejects.toThrow(ForbiddenException);
    expect(runs['start']).not.toHaveBeenCalled();
    expect(runs['resume']).not.toHaveBeenCalled();
  });
});
