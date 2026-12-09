import { Inject, Optional } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { logger } from '@wepublish/utils/api';
import { WebhookEventData, WebhookEventType } from './event-catalogue';
import { WebhookDispatchOptions, WebhookSender } from './webhook-sender';

/** The property `@Webhook` has the sender injected into. */
export const WEBHOOK_SENDER_PROPERTY = '__WEBHOOK_SENDER__';

type Awaitable<Value> = Value | Promise<Value>;

/** What a hook of `@Webhook` is given. Annotate it with the method's types. */
export type WebhookContext<
  Args extends unknown[] = unknown[],
  Result = unknown,
  Before = undefined,
> = {
  /** The instance the method was called on. */
  self: unknown;
  /** The arguments of the call. */
  args: Args;
  /** What the method returned; undefined in the `before` hook. */
  result: Result;
  /** What the `before` hook returned. */
  before: Before;
  /** For reading facts the method does not return. */
  prisma: PrismaClient;
};

/** The payload of the event, or null (or nothing) for no event. */
export type WebhookAfterHook<
  Type extends WebhookEventType,
  Args extends unknown[],
  Result,
  Before,
> = (
  context: WebhookContext<Args, Result, Before>
) => Awaitable<WebhookEventData<Type> | null | undefined | false | ''>;

export type WebhookHooks<
  Type extends WebhookEventType,
  Args extends unknown[],
  Result,
  Before,
> = {
  /**
   * Runs before the method, for what is gone afterwards (the URL of an
   * article that is being unpublished). The method waits for it.
   */
  before?: (
    context: WebhookContext<Args, undefined, undefined>
  ) => Awaitable<Before>;
  after: WebhookAfterHook<Type, Args, Result, Before>;
  /** Names the fact; a second report with the same key sends nothing. */
  dedupeKey?: (data: WebhookEventData<Type>) => string;
  /** The record the event is about, for the delivery log. */
  subject?: (data: WebhookEventData<Type>) => { type: string; id: string };
};

type DecoratedMethod<Args extends unknown[], Result> = {
  value?: (...args: Args) => Promise<Result>;
};

/**
 * Sends a webhook when the decorated method has done its work. Put it on
 * the method that performs the business action:
 *
 * ```ts
 * @Webhook('user.created', ({ result }: WebhookContext<[Input], User>) => ({
 *   userId: result.id, …
 * }))
 * async createUser(input: Input) { … }
 * ```
 *
 * - The payload's type follows from the event type. The hooks' `args` and
 *   `result` are written out and checked against the method.
 * - The method does not wait for the webhook, and neither a hook nor the
 *   sender can make it fail. A method that throws sends nothing.
 * - With `before`, facts can be read that the method is about to change.
 * - It works on calls a class makes to its own methods, and does nothing in
 *   an instance that Nest did not build (a spec that calls `new`).
 */
export function Webhook<
  Type extends WebhookEventType,
  Args extends unknown[] = any[], // eslint-disable-line @typescript-eslint/no-explicit-any
  Result = any, // eslint-disable-line @typescript-eslint/no-explicit-any
  Before = undefined,
>(
  type: Type,
  hooks:
    | WebhookAfterHook<Type, Args, Result, Before>
    | WebhookHooks<Type, Args, Result, Before>
) {
  const { before, after, dedupeKey, subject } =
    typeof hooks === 'function' ?
      ({ after: hooks } as WebhookHooks<Type, Args, Result, Before>)
    : hooks;

  return (
    target: object,
    propertyKey: string | symbol,
    descriptor: DecoratedMethod<Args, Result>
  ) => {
    const origin = descriptor.value as (...args: Args) => Promise<Result>;

    injectSender(target);

    const decorated = async function (this: unknown, ...args: Args) {
      const sender = (this as Record<string, WebhookSender | undefined>)[
        WEBHOOK_SENDER_PROPERTY
      ];

      if (!sender) {
        return origin.apply(this, args);
      }

      const failed = (error: unknown, step: string) =>
        logger('webhook').error(
          { err: error, type, method: String(propertyKey) },
          `Could not ${step} for a webhook`
        );
      const base = { self: this, args, prisma: sender.prisma };
      let state = undefined as Before;
      let readable = true;

      if (before) {
        try {
          state = await before({
            ...base,
            result: undefined,
            before: undefined,
          });
        } catch (error) {
          failed(error, 'read the state before the action');
          readable = false;
        }
      }

      const result = await origin.apply(this, args);

      if (readable) {
        // Not awaited: the caller has its result and goes on.
        void (async () => {
          const data = await after({ ...base, result, before: state });

          if (!data) {
            return;
          }

          const options: WebhookDispatchOptions = {};

          if (dedupeKey) {
            options.dedupeKey = dedupeKey(data);
          }

          if (subject) {
            options.subject = subject(data);
          }

          await sender.dispatch(type, data, options);
        })().catch(error => failed(error, 'build or send the event'));
      }

      return result;
    };

    // What decorators below this one wrote on the method stays readable.
    for (const key of Reflect.getMetadataKeys(origin)) {
      Reflect.defineMetadata(key, Reflect.getMetadata(key, origin), decorated);
    }

    descriptor.value = decorated;
  };
}

// The key Nest keeps a class's injected properties under.
const PROPERTY_DEPS_METADATA = 'self:properties_metadata';

/**
 * Has Nest set the sender on every instance, the way `PrimeDataLoader` gets
 * its dataloader. The sender is a singleton, so this makes no class
 * request-scoped. Optional: a testing module without the webhook module
 * builds the class all the same.
 */
const injectSender = (target: object) => {
  const injected: { key: string }[] =
    Reflect.getMetadata(PROPERTY_DEPS_METADATA, target.constructor) ?? [];

  if (injected.some(({ key }) => key === WEBHOOK_SENDER_PROPERTY)) {
    return;
  }

  Inject(WebhookSender)(target, WEBHOOK_SENDER_PROPERTY);
  Optional()(target, WEBHOOK_SENDER_PROPERTY);
};
