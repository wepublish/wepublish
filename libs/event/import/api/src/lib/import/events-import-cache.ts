import { NamespacedCache } from '@wepublish/kv-ttl-cache/api';
import { EventFromSource } from './events-import.model';

export const EVENTS_IMPORT_CACHE_NAMESPACE = 'events-import';
export const EVENTS_IMPORT_CACHE_TTL_SECONDS = 8 * 60 * 60;

export const EVENTS_IMPORT_SHARED_NAMESPACES: readonly string[] = [
  EVENTS_IMPORT_CACHE_NAMESPACE,
];

export async function loadFeedEvents(
  kv: NamespacedCache,
  source: string,
  load: () => Promise<EventFromSource[]>
): Promise<EventFromSource[]> {
  const ids = await kv.getOrLoadNs(
    EVENTS_IMPORT_CACHE_NAMESPACE,
    source,
    async () => {
      const events = await load();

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
      const byId = new Map((await load()).map(event => [event.id, event]));

      return missing.map(id => byId.get(id) ?? null);
    },
    EVENTS_IMPORT_CACHE_TTL_SECONDS,
    `${source}:`
  );

  return events.filter((event): event is EventFromSource => event !== null);
}
