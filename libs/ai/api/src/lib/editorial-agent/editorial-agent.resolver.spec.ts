import { ForbiddenException } from '@nestjs/common';
import { AuthSession, AuthSessionType } from '@wepublish/authentication/api';
import {
  CanGetArticle,
  CanGetEditorialAgent,
  CanRunEditorialAgent,
  CanUpdateEditorialAgent,
} from '@wepublish/permissions';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
import type { Mock } from 'vitest';

import { AiChatService } from '../chat/ai-chat.service';
import {
  DEFAULT_EDITORIAL_AGENT,
  defaultSubAgentPrompt,
} from './default-agents';
import {
  EditorialAgentResolver,
  EditorialAgentRuleResolver,
  EditorialAgentRunResolver,
  EditorialSubAgentResolver,
} from './editorial-agent.resolver';
import { EditorialAgentService } from './editorial-agent.service';
import { EditorialAgentRunService } from './editorial-agent-run.service';

const userSession = (...permissionIDs: string[]) =>
  ({
    type: AuthSessionType.User,
    user: { id: 'user-1' },
    roles: [{ id: 'role-1', permissionIDs }],
  }) as unknown as AuthSession;

const apiTokenSession = (...permissions: string[]) =>
  ({
    type: AuthSessionType.ApiToken,
    id: 'key-1',
    permissions,
    createdBy: { id: 'user-2' },
  }) as unknown as AuthSession;

const permissionsOn = (prototype: object, method: string) =>
  Reflect.getMetadata(
    PERMISSIONS_METADATA_KEY,
    (prototype as Record<string, unknown>)[method] as object
  );

describe('EditorialAgentRuleResolver', () => {
  const resolver = new EditorialAgentRuleResolver();
  const rule = {
    sourceQuote: 'laut Insidern',
    sourceMessage: 'Die Quelle fehlt.',
  };

  it('shows the passage a rule came from to someone who may read articles', () => {
    const session = userSession(CanGetEditorialAgent.id, CanGetArticle.id);

    expect(resolver.sourceQuote(rule, session)).toBe('laut Insidern');
    expect(resolver.sourceMessage(rule, session)).toBe('Die Quelle fehlt.');
  });

  it.each([
    userSession(CanGetEditorialAgent.id, CanUpdateEditorialAgent.id),
    apiTokenSession(CanGetEditorialAgent.id),
    null,
  ])('keeps it from everybody else', session => {
    expect(resolver.sourceQuote(rule, session)).toBeNull();
    expect(resolver.sourceMessage(rule, session)).toBeNull();
  });
});

describe('EditorialAgentResolver', () => {
  let agents: Record<string, Mock>;
  let chat: Record<string, Mock>;
  let resolver: EditorialAgentResolver;

  beforeEach(() => {
    agents = {
      getAgent: vi.fn().mockResolvedValue({ id: 'agent-1' }),
      updateAgent: vi.fn().mockResolvedValue({ id: 'agent-1' }),
      createSubAgent: vi.fn().mockResolvedValue({ id: 'sub-2' }),
      updateSubAgent: vi.fn().mockResolvedValue({ id: 'sub-1' }),
      deleteSubAgent: vi.fn().mockResolvedValue({ id: 'sub-1' }),
      createRule: vi.fn().mockResolvedValue({ id: 'rule-1' }),
      updateRule: vi.fn().mockResolvedValue({ id: 'rule-1' }),
      deleteRule: vi.fn().mockResolvedValue({ id: 'rule-1' }),
      decideRules: vi.fn().mockResolvedValue([{ id: 'rule-1' }]),
    };
    chat = { providers: vi.fn().mockResolvedValue([{ id: 'claude' }]) };
    resolver = new EditorialAgentResolver(
      agents as unknown as EditorialAgentService,
      chat as unknown as AiChatService
    );
  });

  it.each(['editorialAgent', 'editorialAgentProviders'])(
    'lets %s be read by whoever may see or edit the agent',
    method => {
      expect(permissionsOn(EditorialAgentResolver.prototype, method)).toEqual([
        CanGetEditorialAgent,
        CanUpdateEditorialAgent,
      ]);
    }
  );

  it.each([
    'updateEditorialAgent',
    'createEditorialSubAgent',
    'updateEditorialSubAgent',
    'deleteEditorialSubAgent',
    'createEditorialAgentRule',
    'updateEditorialAgentRule',
    'deleteEditorialAgentRule',
    'decideEditorialAgentRules',
  ])('guards %s with the permission to edit the agent', method => {
    expect(permissionsOn(EditorialAgentResolver.prototype, method)).toEqual([
      CanUpdateEditorialAgent,
    ]);
  });

  it('returns the agent and the integrations it can use', async () => {
    await expect(resolver.editorialAgent()).resolves.toEqual({ id: 'agent-1' });
    await expect(resolver.editorialAgentProviders()).resolves.toEqual([
      { id: 'claude' },
    ]);
  });

  it('hands changes to the service', async () => {
    const subAgent = {
      name: 'Hausstil',
      prompt: 'Achte auf den Hausstil.',
      active: true,
    };

    await resolver.updateEditorialAgent({
      prompt: 'Neu',
      providerId: 'claude',
    });
    await resolver.createEditorialSubAgent(subAgent);
    await resolver.updateEditorialSubAgent({ id: 'sub-1', ...subAgent });
    await resolver.deleteEditorialSubAgent('sub-1');

    expect(agents['updateAgent']).toHaveBeenCalledWith({
      prompt: 'Neu',
      providerId: 'claude',
    });
    expect(agents['createSubAgent']).toHaveBeenCalledWith(subAgent);
    expect(agents['updateSubAgent']).toHaveBeenCalledWith('sub-1', subAgent);
    expect(agents['deleteSubAgent']).toHaveBeenCalledWith('sub-1');
  });

  it('adds, changes and deletes rules in the name of the caller', async () => {
    await resolver.createEditorialAgentRule(
      { text: 'Regel' },
      userSession(CanUpdateEditorialAgent.id)
    );
    await resolver.updateEditorialAgentRule(
      { id: 'rule-1', text: 'Neu', active: false },
      apiTokenSession(CanUpdateEditorialAgent.id)
    );
    await resolver.deleteEditorialAgentRule('rule-1');

    expect(agents['createRule']).toHaveBeenCalledWith(
      { text: 'Regel' },
      { userId: 'user-1', apiTokenId: null }
    );
    expect(agents['updateRule']).toHaveBeenCalledWith(
      'rule-1',
      { text: 'Neu', active: false },
      { userId: 'user-2', apiTokenId: 'key-1' }
    );
    expect(agents['deleteRule']).toHaveBeenCalledWith('rule-1');
  });

  it('only turns a finding into a rule for someone who may read articles', async () => {
    const input = { text: 'Regel', findingId: 'finding-1' };

    await expect(
      resolver.createEditorialAgentRule(
        input,
        userSession(CanUpdateEditorialAgent.id)
      )
    ).rejects.toThrow(ForbiddenException);
    expect(agents['createRule']).not.toHaveBeenCalled();

    await resolver.createEditorialAgentRule(
      input,
      userSession(CanUpdateEditorialAgent.id, CanGetArticle.id)
    );

    expect(agents['createRule']).toHaveBeenCalledWith(input, {
      userId: 'user-1',
      apiTokenId: null,
    });
  });

  it('knows the shipped prompts, so the editor can restore them', () => {
    expect(resolver.defaultPrompt()).toBe(DEFAULT_EDITORIAL_AGENT.prompt);

    const subAgents = new EditorialSubAgentResolver();

    expect(subAgents.defaultPrompt({ key: 'spelling' })).toBe(
      defaultSubAgentPrompt('spelling')
    );
    expect(subAgents.defaultPrompt({ key: null })).toBeNull();
  });
});

describe('EditorialAgentRunResolver', () => {
  let runs: Record<string, Mock>;
  let resolver: EditorialAgentRunResolver;
  const editor = userSession(CanRunEditorialAgent.id, CanGetArticle.id);
  const withoutArticles = userSession(CanRunEditorialAgent.id);

  beforeEach(() => {
    runs = {
      start: vi.fn().mockResolvedValue({ id: 'run-1' }),
      stop: vi.fn().mockResolvedValue({ id: 'run-1' }),
      findRun: vi.fn().mockResolvedValue({ id: 'run-1' }),
      latestRun: vi.fn().mockResolvedValue(null),
      latestRuns: vi.fn().mockResolvedValue([{ id: 'run-1' }]),
      resolveFinding: vi.fn().mockResolvedValue({ id: 'finding-1' }),
      placement: vi.fn().mockResolvedValue({ positions: [] }),
      draftChange: vi.fn().mockResolvedValue({ edits: [], note: null }),
    };
    resolver = new EditorialAgentRunResolver(
      runs as unknown as EditorialAgentRunService
    );
  });

  it.each([
    'startEditorialAgentRun',
    'stopEditorialAgentRun',
    'editorialAgentRun',
    'latestEditorialAgentRun',
    'latestEditorialAgentRuns',
    'resolveEditorialAgentFinding',
    'draftEditorialAgentChange',
    'editorialAgentRunPlacement',
  ])('guards %s with the permission to run the agent', method => {
    expect(permissionsOn(EditorialAgentRunResolver.prototype, method)).toEqual([
      CanRunEditorialAgent,
    ]);
  });

  it('starts a review in the name of the signed-in user', async () => {
    await expect(
      resolver.startEditorialAgentRun('article-1', editor)
    ).resolves.toEqual({ id: 'run-1' });
    expect(runs['start']).toHaveBeenCalledWith('article-1', {
      userId: 'user-1',
      apiTokenId: null,
    });
  });

  it('reads the latest reviews of many articles', async () => {
    await expect(
      resolver.latestEditorialAgentRuns(['article-1', 'article-2'], editor)
    ).resolves.toEqual([{ id: 'run-1' }]);
    expect(runs['latestRuns']).toHaveBeenCalledWith(['article-1', 'article-2']);
  });

  it('stops a review', async () => {
    await expect(
      resolver.stopEditorialAgentRun('run-1', editor)
    ).resolves.toEqual({ id: 'run-1' });
    expect(runs['stop']).toHaveBeenCalledWith('run-1');
  });

  it('starts a review for an API key in the name of its creator', async () => {
    await resolver.startEditorialAgentRun(
      'article-1',
      apiTokenSession(CanRunEditorialAgent.id, CanGetArticle.id)
    );

    expect(runs['start']).toHaveBeenCalledWith('article-1', {
      userId: 'user-2',
      apiTokenId: 'key-1',
    });
  });

  it('reads runs and ticks findings off', async () => {
    await expect(resolver.editorialAgentRun('run-1', editor)).resolves.toEqual({
      id: 'run-1',
    });
    await expect(
      resolver.latestEditorialAgentRun('article-1', editor)
    ).resolves.toBeNull();
    await resolver.resolveEditorialAgentFinding('finding-1', true, editor);
    await resolver.editorialAgentRunPlacement('run-1', 'revision-2', editor);
    await resolver.draftEditorialAgentChange('finding-1', ['Text'], 0, editor);

    expect(runs['findRun']).toHaveBeenCalledWith('run-1');
    expect(runs['latestRun']).toHaveBeenCalledWith('article-1');
    expect(runs['resolveFinding']).toHaveBeenCalledWith('finding-1', true);
    expect(runs['placement']).toHaveBeenCalledWith('run-1', 'revision-2');
    expect(runs['draftChange']).toHaveBeenCalledWith('finding-1', ['Text'], 0);
  });

  it('drafts a rule for someone who may add rules and read articles', async () => {
    runs['draftRule'] = vi.fn().mockResolvedValue('Regel');

    expect(
      permissionsOn(
        EditorialAgentRunResolver.prototype,
        'draftEditorialAgentRule'
      )
    ).toEqual([CanUpdateEditorialAgent]);
    await expect(
      resolver.draftEditorialAgentRule(
        'finding-1',
        userSession(CanUpdateEditorialAgent.id, CanGetArticle.id)
      )
    ).resolves.toBe('Regel');
    await expect(
      resolver.draftEditorialAgentRule(
        'finding-1',
        userSession(CanUpdateEditorialAgent.id)
      )
    ).rejects.toThrow(ForbiddenException);
    expect(runs['draftRule']).toHaveBeenCalledTimes(1);
  });

  it('keeps unpublished text from someone who may not read articles', async () => {
    await expect(
      resolver.startEditorialAgentRun('article-1', withoutArticles)
    ).rejects.toThrow(ForbiddenException);
    await expect(
      resolver.latestEditorialAgentRuns(['article-1'], withoutArticles)
    ).rejects.toThrow(ForbiddenException);
    await expect(
      resolver.stopEditorialAgentRun('run-1', withoutArticles)
    ).rejects.toThrow(ForbiddenException);
    await expect(
      resolver.editorialAgentRun('run-1', withoutArticles)
    ).rejects.toThrow(ForbiddenException);
    await expect(
      resolver.latestEditorialAgentRun('article-1', withoutArticles)
    ).rejects.toThrow(ForbiddenException);
    await expect(
      resolver.resolveEditorialAgentFinding('finding-1', true, withoutArticles)
    ).rejects.toThrow(ForbiddenException);
    await expect(
      resolver.editorialAgentRunPlacement(
        'run-1',
        'revision-2',
        withoutArticles
      )
    ).rejects.toThrow(ForbiddenException);
    await expect(
      resolver.draftEditorialAgentChange(
        'finding-1',
        ['Text'],
        null,
        withoutArticles
      )
    ).rejects.toThrow(ForbiddenException);
    await expect(
      resolver.latestEditorialAgentRun(
        'article-1',
        apiTokenSession(CanRunEditorialAgent.id)
      )
    ).rejects.toThrow(ForbiddenException);

    expect(runs['start']).not.toHaveBeenCalled();
    expect(runs['findRun']).not.toHaveBeenCalled();
    expect(runs['latestRun']).not.toHaveBeenCalled();
    expect(runs['resolveFinding']).not.toHaveBeenCalled();
    expect(runs['draftChange']).not.toHaveBeenCalled();
    expect(runs['placement']).not.toHaveBeenCalled();
  });
});
