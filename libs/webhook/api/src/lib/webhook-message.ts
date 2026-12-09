import { PrismaClient } from '@prisma/client';
import { WebhookMessage } from './event-catalogue';

type MessageEvent = { type: string; createdAt: Date; payload: unknown };

/**
 * The body of a message for an endpoint. Personal data is looked up now and
 * never stored with the event, so a retry carries the user's current name
 * and email: the body can differ between attempts, the id does not.
 *
 * The one place that builds it, so anything that shows a message to someone
 * cannot drift from what is delivered.
 */
export const buildWebhookMessage = async (
  prisma: Pick<PrismaClient, 'user'>,
  event: MessageEvent,
  includePersonalData: boolean
): Promise<WebhookMessage> => {
  const data = { ...(event.payload as Record<string, unknown>) };

  if (includePersonalData && typeof data['userId'] === 'string') {
    data['user'] = await prisma.user.findUnique({
      where: { id: data['userId'] },
      select: { firstName: true, name: true, email: true },
    });
  }

  return {
    type: event.type,
    timestamp: event.createdAt.toISOString(),
    data,
  };
};
