import { Test, TestingModule } from '@nestjs/testing';
import { ActionService } from './action.service';
import { ActionType } from './action.model';
import { PrismaClient } from '@prisma/client';
import { AuthSession, AuthSessionType } from '@wepublish/authentication/api';

describe('ActionService', () => {
  let service: ActionService;
  let prismaMock: any;

  beforeEach(async () => {
    prismaMock = {
      article: {
        findMany: vi.fn(),
      },
      page: {
        findMany: vi.fn(),
      },
      comment: {
        findMany: vi.fn(),
      },
      author: {
        findMany: vi.fn(),
      },
      subscription: {
        findMany: vi.fn(),
      },
      poll: {
        findMany: vi.fn(),
      },
      user: {
        findMany: vi.fn(),
      },
      event: {
        findMany: vi.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActionService,
        { provide: PrismaClient, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<ActionService>(ActionService);
  });

  it('should get actions', async () => {
    prismaMock.article.findMany.mockResolvedValueOnce([
      { id: '1', createdAt: new Date('2023-01-01T00:00:00Z') },
      { id: '2', createdAt: new Date('2023-01-06T00:00:00Z') },
      { id: '2', createdAt: new Date('2023-01-07T00:00:00Z') },
    ]);
    prismaMock.page.findMany.mockResolvedValueOnce([
      { id: '2', createdAt: new Date('2023-01-02T00:00:00Z') },
    ]);
    prismaMock.comment.findMany.mockResolvedValueOnce([
      { id: '3', createdAt: new Date('2023-01-03T00:00:00Z') },
    ]);
    prismaMock.author.findMany.mockResolvedValueOnce([
      { id: '4', createdAt: new Date('2023-01-02T00:00:00Z') },
      { id: '4', createdAt: new Date('2023-01-04T00:00:00Z') },
    ]);
    prismaMock.subscription.findMany.mockResolvedValueOnce([
      { id: '5', createdAt: new Date('2023-01-03T00:00:00Z') },
    ]);
    prismaMock.poll.findMany.mockResolvedValueOnce([
      { id: '6', opensAt: new Date('2023-01-06T00:00:00Z') },
    ]);
    prismaMock.user.findMany.mockResolvedValueOnce([
      { id: '7', createdAt: new Date('2023-01-07T00:00:00Z') },
    ]);
    prismaMock.event.findMany.mockResolvedValueOnce([
      { id: '8', createdAt: new Date('2023-01-08T00:00:00Z') },
    ]);

    const actions = await service.getActions();

    expect(prismaMock.article.findMany).toHaveBeenCalled();
    expect(prismaMock.page.findMany).toHaveBeenCalled();
    expect(prismaMock.comment.findMany).toHaveBeenCalled();
    expect(prismaMock.author.findMany).toHaveBeenCalled();
    expect(prismaMock.subscription.findMany).toHaveBeenCalled();
    expect(prismaMock.poll.findMany).toHaveBeenCalled();
    expect(prismaMock.user.findMany).toHaveBeenCalled();
    expect(prismaMock.event.findMany).toHaveBeenCalled();
    expect(actions).toMatchSnapshot();
  });

  it('only queries and returns the requested types', async () => {
    prismaMock.comment.findMany.mockResolvedValueOnce([
      { id: '3', createdAt: new Date('2023-01-03T00:00:00Z') },
    ]);

    const actions = await service.getActions([ActionType.CommentCreated]);

    expect(prismaMock.comment.findMany).toHaveBeenCalled();
    expect(prismaMock.article.findMany).not.toHaveBeenCalled();
    expect(prismaMock.user.findMany).not.toHaveBeenCalled();
    expect(actions).toEqual([
      {
        date: new Date('2023-01-03T00:00:00Z'),
        actionType: ActionType.CommentCreated,
        commentId: '3',
      },
    ]);
  });

  it('scopes event actions to the events the session manages', async () => {
    prismaMock.event.findMany.mockResolvedValueOnce([]);
    const session = {
      type: AuthSessionType.User,
      user: { id: 'user-1' },
      roles: [],
      organizationIds: [],
    } as unknown as AuthSession;

    const actions = await service.getActions(
      [ActionType.EventCreated],
      session
    );

    expect(prismaMock.event.findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { organizationId: { in: [] } },
          { ownerId: 'user-1', organizationId: null },
        ],
      },
      take: 50,
      orderBy: { createdAt: 'desc' },
    });
    expect(actions).toEqual([]);
  });

  it('shows no event actions to a session without any event scope', async () => {
    prismaMock.event.findMany.mockResolvedValueOnce([]);

    await service.getActions([ActionType.EventCreated], undefined);

    expect(prismaMock.event.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: { in: [] } } })
    );
  });
});
