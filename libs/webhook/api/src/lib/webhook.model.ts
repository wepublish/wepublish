import {
  ArgsType,
  Field,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { PageInfo } from '@wepublish/utils/api';
import { GraphQLJSONObject } from 'graphql-type-json';

export enum WebhookEndpointStatus {
  active = 'active',
  paused = 'paused',
  disabled = 'disabled',
}

/** The values are the ones `@nestjs/webhooks` stores. */
export enum WebhookDeliveryStatus {
  pending = 'pending',
  succeeded = 'succeeded',
  failed = 'failed',
}

export enum WebhookDeliveryFailureReason {
  exhausted = 'exhausted',
  rejected = 'rejected',
  endpointDisabled = 'endpoint-disabled',
  endpointDeleted = 'endpoint-deleted',
}

registerEnumType(WebhookEndpointStatus, {
  name: 'WebhookEndpointStatus',
  description: `Active: messages are sent. Paused: switched off by a person, or because its creator may no longer read what it sends. Disabled: switched off because the receiver answered 410 Gone or accepted nothing for five days. While an endpoint is not active nothing is sent to it and nothing is kept for it.`,
});

registerEnumType(WebhookDeliveryStatus, {
  name: 'WebhookDeliveryStatus',
  description: `Pending is on its way; succeeded and failed have ended and can be sent again.`,
});

registerEnumType(WebhookDeliveryFailureReason, {
  name: 'WebhookDeliveryFailureReason',
  description: `Exhausted: the receiver did not accept it. Rejected: it was refused before or by the receiver for good, e.g. the creator lost access. EndpointDisabled / endpointDeleted: the endpoint was switched off or deleted before the message's turn came.`,
});

@ObjectType({
  description: `A receiver of webhooks. Its signing secret is returned once, when it is created or rotated, and never here.`,
})
export class WebhookEndpoint {
  @Field(() => String)
  id!: string;

  @Field(() => Date)
  createdAt!: Date;

  @Field(() => Date)
  modifiedAt!: Date;

  @Field(() => String)
  url!: string;

  @Field(() => String)
  description!: string;

  @Field(() => [String])
  eventTypes!: string[];

  @Field(() => Boolean, {
    description: `Adds the name and email of the user an event is about to each message. Chosen when the endpoint is created; it cannot be changed afterwards.`,
  })
  includePersonalData!: boolean;

  @Field(() => WebhookEndpointStatus)
  status!: WebhookEndpointStatus;

  @Field(() => String, {
    nullable: true,
    description: `Why the endpoint was paused or switched off, when the system did it.`,
  })
  statusReason?: string | null;

  @Field(() => String, {
    nullable: true,
    description: `The user the endpoint sends on behalf of: it receives what this user may read.`,
  })
  createdById?: string | null;

  @Field(() => String, {
    nullable: true,
    description: `The API key the endpoint was registered with, if it was.`,
  })
  apiTokenId?: string | null;

  @Field(() => Date, {
    nullable: true,
    description: `Since when no message has been accepted. After five days the endpoint is switched off.`,
  })
  failingSince?: Date | null;

  @Field(() => [String], {
    description: `Users who get a mail, besides the creator, when the endpoint is paused or switched off.`,
  })
  notifyUserIds!: string[];
}

@ObjectType({
  description: `An endpoint with its signing secret. The secret is returned exactly once and cannot be retrieved again.`,
})
export class WebhookEndpointWithSecret {
  @Field(() => WebhookEndpoint)
  endpoint!: WebhookEndpoint;

  @Field(() => String, {
    description: `The signing secret (whsec_…) the receiver verifies messages with.`,
  })
  secret!: string;
}

@ObjectType()
export class WebhookEventTypeInfo {
  @Field(() => String)
  type!: string;

  @Field(() => String)
  description!: string;

  @Field(() => String, {
    description: `The permission an endpoint's creator needs for this event to be sent.`,
  })
  permission!: string;

  @Field(() => Boolean, {
    description: `Whether you hold that permission, and so may subscribe an endpoint to it.`,
  })
  permitted!: boolean;

  @Field(() => GraphQLJSONObject, {
    description: `An example of the message's data.`,
  })
  example!: Record<string, unknown>;
}

@ObjectType({ description: `The message of a delivery.` })
export class WebhookEvent {
  @Field(() => String, {
    description: `The webhook-id header of every request that carries this message; receivers de-duplicate by it.`,
  })
  id!: string;

  @Field(() => Date)
  createdAt!: Date;

  @Field(() => String)
  type!: string;

  @Field(() => GraphQLJSONObject, {
    description: `The message's data as it is sent, with the user's name and email for an endpoint that asked for personal data.`,
  })
  payload!: Record<string, unknown>;

  @Field(() => Boolean, {
    description: `Sent with sendWebhookTestEvent; nothing happened.`,
  })
  isTest!: boolean;
}

@ObjectType({ description: `One HTTP request of a delivery.` })
export class WebhookAttempt {
  @Field(() => String)
  id!: string;

  @Field(() => Date)
  startedAt!: Date;

  @Field(() => Int)
  durationMs!: number;

  @Field(() => Int, { nullable: true })
  responseStatus?: number | null;

  @Field(() => String, {
    nullable: true,
    description: `The start of the receiver's answer.`,
  })
  responseBody?: string | null;

  @Field(() => String, {
    nullable: true,
    description: `Why no answer came, e.g. a timeout or a refused address.`,
  })
  error?: string | null;
}

@ObjectType({ description: `One message for one endpoint.` })
export class WebhookDelivery {
  @Field(() => String)
  id!: string;

  @Field(() => Date)
  createdAt!: Date;

  @Field(() => Date, {
    nullable: true,
    description: `When it succeeded or failed; null while it is pending.`,
  })
  completedAt?: Date | null;

  @Field(() => WebhookDeliveryStatus)
  status!: WebhookDeliveryStatus;

  @Field(() => WebhookDeliveryFailureReason, { nullable: true })
  failureReason?: WebhookDeliveryFailureReason | null;

  @Field(() => String, {
    nullable: true,
    description: `What went wrong last, also when no request was made.`,
  })
  lastError?: string | null;

  @Field(() => Int, {
    description: `Requests made in the current run; starts over on a redelivery.`,
  })
  attemptCount!: number;

  @Field(() => Date, { nullable: true })
  nextAttemptAt?: Date | null;

  @Field(() => String, {
    description: `The webhook-id header of every request of this delivery; receivers de-duplicate by it.`,
  })
  messageId!: string;

  @Field(() => String)
  endpointId!: string;

  @Field(() => WebhookEndpoint, {
    nullable: true,
    description: `Null once the endpoint is deleted; its deliveries stay in the log.`,
  })
  endpoint?: WebhookEndpoint | null;

  @Field(() => WebhookEvent)
  event!: WebhookEvent;

  @Field(() => [WebhookAttempt], {
    description: `Every request ever made for this delivery, oldest first.`,
  })
  attempts!: WebhookAttempt[];
}

@ObjectType()
export class PaginatedWebhookDeliveries {
  @Field(() => [WebhookDelivery])
  nodes!: WebhookDelivery[];

  @Field(() => PageInfo)
  pageInfo!: PageInfo;

  @Field(() => Int, {
    description: `The log is not counted. This is how many deliveries are known to exist up to here: one more than this page ends at when there is a next page.`,
  })
  totalCount!: number;
}

@ArgsType()
export class CreateWebhookEndpointArgs {
  @Field(() => String, {
    description: `Where messages are sent: https, a public host.`,
  })
  url!: string;

  @Field(() => String, { nullable: true })
  description?: string;

  @Field(() => [String], {
    description: `From webhookEventTypes; only types you are permitted to read.`,
  })
  eventTypes!: string[];

  @Field(() => Boolean, {
    nullable: true,
    defaultValue: false,
    description: `Needs CAN_GET_USER. Cannot be changed afterwards.`,
  })
  includePersonalData?: boolean;

  @Field(() => [String], {
    nullable: true,
    description: `Users who get a mail, besides the creator, when the endpoint is paused or switched off. From webhookNotifiableUsers.`,
  })
  notifyUserIds?: string[];
}

@ArgsType()
export class UpdateWebhookEndpointArgs {
  @Field(() => String)
  id!: string;

  @Field(() => String, { nullable: true })
  url?: string;

  @Field(() => String, { nullable: true })
  description?: string;

  @Field(() => [String], { nullable: true })
  eventTypes?: string[];

  @Field(() => [String], {
    nullable: true,
    description: `Users who get a mail, besides the creator, when the endpoint is paused or switched off. From webhookNotifiableUsers.`,
  })
  notifyUserIds?: string[];
}

@ArgsType()
export class WebhookDeliveryListArgs {
  @Field(() => String, { nullable: true })
  endpointId?: string;

  @Field(() => String, { nullable: true })
  eventType?: string;

  @Field(() => WebhookDeliveryStatus, { nullable: true })
  status?: WebhookDeliveryStatus;

  @Field(() => Int, { nullable: true, defaultValue: 10 })
  take?: number;

  @Field(() => Int, { nullable: true, defaultValue: 0 })
  skip?: number;
}

@ArgsType()
export class WebhookEventSamplesArgs {
  @Field(() => String, { description: `From webhookEventTypes.` })
  type!: string;

  @Field(() => Boolean, {
    nullable: true,
    defaultValue: false,
    description: `Adds name and email as an endpoint with personal data would get them. Needs CAN_GET_USER.`,
  })
  includePersonalData?: boolean;
}

@ObjectType({
  description: `A message as an endpoint receives it: the request body, plus the id from its webhook-id header.`,
})
export class WebhookEventSample {
  @Field(() => String, {
    description: `The webhook-id header. "msg_example" marks the catalogue's example, shown while no message of the type is in the delivery log.`,
  })
  id!: string;

  @Field(() => String)
  type!: string;

  @Field(() => String, { description: `When it happened, ISO 8601.` })
  timestamp!: string;

  @Field(() => GraphQLJSONObject)
  data!: Record<string, unknown>;
}

@ObjectType({
  description: `Who you are talking to, for software that connects with an API key.`,
})
export class WebhookConnection {
  @Field(() => String, { description: `The host of the publication's website.` })
  instanceName!: string;

  @Field(() => String, {
    nullable: true,
    description: `The name of the API key the request was made with; null for a signed-in user.`,
  })
  keyName?: string | null;
}
