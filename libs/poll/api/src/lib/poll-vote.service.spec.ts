import { PollVoteService } from './poll-vote.service';

describe('PollVoteService.getPollVotes', () => {
  it('finds the votes of one user', async () => {
    const pollVote = {
      count: vi.fn().mockResolvedValue(0),
      findMany: vi.fn().mockResolvedValue([]),
    };
    const service = new PollVoteService(
      {} as any,
      { pollVote } as any,
      {} as any,
      {} as any
    );

    await service.getPollVotes({ filter: { pollId: 'p1', userId: 'u1' } });

    for (const query of [pollVote.count, pollVote.findMany]) {
      const conditions = query.mock.calls[0][0].where.AND;

      expect(conditions).toContainEqual({ pollId: 'p1' });
      expect(conditions).toContainEqual({ userId: 'u1' });
    }
  });
});
