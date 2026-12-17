import { NamespacedCache } from '@wepublish/kv-ttl-cache/api';
import { EventFromSource } from './events-import.model';

export const EVENTS_IMPORT_CACHE_NAMESPACE = 'events-import';
export const EVENTS_IMPORT_CACHE_TTL_SECONDS = 8 * 60 * 60;

export const EVENTS_IMPORT_FAILURE_TTL_SECONDS = 5 * 60;

export const EVENTS_IMPORT_SHARED_NAMESPACES: readonly string[] = [
  EVENTS_IMPORT_CACHE_NAMESPACE,
];

const loadUnlessFailed = async (
  kv: NamespacedCache,
  source: string,
  load: () => Promise<EventFromSource[]>
) => {
  const failureKey = `failed:${source}`;
  const failure = await kv.getNs<string>(
    EVENTS_IMPORT_CACHE_NAMESPACE,
    failureKey
  );

  if (failure) {
    throw new Error(failure);
  }

  try {
    return await load();
  } catch (error) {
    const message = `${error instanceof Error ? error.message : String(error)} The ${source} feed is asked again 5 minutes after it failed; try again then.`;

    await kv.setNs(
      EVENTS_IMPORT_CACHE_NAMESPACE,
      failureKey,
      message,
      EVENTS_IMPORT_FAILURE_TTL_SECONDS
    );

    throw new Error(message);
  }
};

export async function loadFeedEvents(
  kv: NamespacedCache,
  source: string,
  load: () => Promise<EventFromSource[]>
): Promise<EventFromSource[]> {
  const ids = await kv.getOrLoadNs(
    EVENTS_IMPORT_CACHE_NAMESPACE,
    source,
    async () => {
      const events = await loadUnlessFailed(kv, source, load);

      await Promise.all(
        events.map(event =>
          kv.setNs(
            EVENTS_IMPORT_CACHE_NAMESPACE,
            `${source}:${event.id}`,
            event,
            EVENTS_IMPORT_CACHE_TTL_SECONDS
          )
        )
      );

      return events.map(event => event.id);
    },
    EVENTS_IMPORT_CACHE_TTL_SECONDS
  );

  const events = await kv.getOrLoadManyNs<EventFromSource>(
    EVENTS_IMPORT_CACHE_NAMESPACE,
    ids,
    async missing => {
      const byId = new Map(
        (await loadUnlessFailed(kv, source, load)).map(event => [
          event.id,
          event,
        ])
      );

      return missing.map(id => byId.get(id) ?? null);
    },
    EVENTS_IMPORT_CACHE_TTL_SECONDS,
    `${source}:`
  );

  return events.filter((event): event is EventFromSource => event !== null);
}
