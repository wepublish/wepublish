import { eventByIdRoute, eventBySlugRoute } from './events';

const loadEvent = vi.fn();

vi.mock('../pages/event-list-page', () => ({
  loadEvent: (...args: unknown[]) => loadEvent(...args),
  loadEventList: vi.fn(),
  EventListPage: () => null,
  eventListSearchSchema: {},
  DEFAULT_EVENT_LIST_TAKE: 25,
}));
vi.mock('../apollo', () => ({ mergeApolloCache: vi.fn() }));
vi.mock('@wepublish/event/website', () => ({ EventContainer: () => null }));
vi.mock('../pages/404-page', () => ({ FourOhFourPage: () => null }));

const context = () => ({ apolloClient: {} });

describe('event route loaders', () => {
  beforeEach(() => {
    loadEvent.mockReset();
    loadEvent.mockResolvedValue({ apollo: undefined, notFound: false });
  });

  it('asks for the event by slug, as `pages/event/[slug].tsx` did', async () => {
    await eventBySlugRoute().loader({
      context: context(),
      params: { slug: 'cool-concert' },
    } as never);

    expect(loadEvent).toHaveBeenCalledWith({ data: { slug: 'cool-concert' } });
  });

  it('asks for the event by id, as `pages/event/id/[id].tsx` did', async () => {
    await eventByIdRoute().loader({
      context: context(),
      params: { id: 'abc' },
    } as never);

    expect(loadEvent).toHaveBeenCalledWith({ data: { id: 'abc' } });
  });
});
