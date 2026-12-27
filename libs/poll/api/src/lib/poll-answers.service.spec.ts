import { PollAnswerResolver } from './poll-answer.resolver';
import { PollService } from './poll.service';

describe('the answers of a poll', () => {
  const setup = () => {
    const counted = ({ data, include }: any) => ({
      id: 'a1',
      ...data,
      ...(include?._count && { _count: { votes: 0 } }),
    });
    const prisma = {
      poll: { create: vi.fn(async ({ data }: any) => ({ id: 'p1', ...data })) },
      pollAnswer: {
        create: vi.fn(async (args: any) => counted(args)),
        delete: vi.fn(async (args: any) => counted(args)),
        findUnique: vi.fn(async () => ({ poll: { answers: [{}, {}, {}] } })),
      },
      pollExternalVoteSource: { findMany: vi.fn(async () => []) },
    };
    const service = new PollService(
      prisma as any,
      { invalidate: vi.fn() } as any
    );
    Object.assign(service, {
      __DATALOADER__PollDataloaderService: { prime: vi.fn() },
    });

    return { prisma, service, resolver: new PollAnswerResolver(service) };
  };

  const opensAt = new Date('2026-12-17T08:00:00Z');

  it('can be given when the poll is created, and keep their order', async () => {
    const { prisma, service } = setup();

    await service.createPoll({
      question: 'Soll das Bad saniert werden?',
      opensAt,
      answers: ['Ja', 'Nein', 'Weiss nicht'],
    });

    const { answers, question } = prisma.poll.create.mock.calls[0][0].data;
    const created = answers.createMany.data;

    expect(question).toBe('Soll das Bad saniert werden?');
    expect(created.map(({ answer }: any) => answer)).toEqual([
      'Ja',
      'Nein',
      'Weiss nicht',
    ]);
    expect(+created[0].createdAt).toBeLessThan(+created[1].createdAt);
    expect(+created[1].createdAt).toBeLessThan(+created[2].createdAt);
  });

  it.each([undefined, []])('are two empty ones for %o', async answers => {
    const { prisma, service } = setup();

    await service.createPoll({ opensAt, answers });

    expect(
      prisma.poll.create.mock.calls[0][0].data.answers.createMany.data
    ).toMatchObject([{ answer: '' }, { answer: '' }]);
  });

  it.each(['createPollAnswer', 'deletePollAnswer'] as const)(
    'tell their votes after %s',
    async mutation => {
      const { resolver } = setup();
      const answer = await resolver[mutation](
        (mutation === 'createPollAnswer' ?
          { pollId: 'p1', answer: 'Vielleicht' }
        : 'a1') as never
      );

      await expect(resolver.votes(answer as never)).resolves.toBe(0);
    }
  );
});
