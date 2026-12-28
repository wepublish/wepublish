import { trimTrailingSlashes } from '@wepublish/utils/api';

import { AiChatConfig, AiChatRequest } from './ai-chat.model';
import { aiFetch, GEMINI_URL } from './ai-fetch';
import { type ChatStream, streamChat } from './chat-stream';
import { firstRecord, recordOf } from './http-chat';

const textsOf = (candidate: Record<string, unknown>): string[] => {
  const parts = recordOf(candidate['content'])['parts'];

  return (Array.isArray(parts) ? parts : [])
    .map(recordOf)
    .flatMap(part =>
      typeof part['text'] === 'string' && part['thought'] !== true ?
        [part['text']]
      : []
    );
};

const readAnswer: ChatStream['read'] = async events => {
  const parts: { text: string }[] = [];
  let promptFeedback: unknown;
  let finishReason: unknown;

  for await (const event of events) {
    const answer = recordOf(event);
    const candidate = firstRecord(answer['candidates']);

    parts.push(...textsOf(candidate).map(text => ({ text })));
    promptFeedback = answer['promptFeedback'] ?? promptFeedback;
    finishReason = candidate['finishReason'] ?? finishReason;
  }

  return finishReason || recordOf(promptFeedback)['blockReason'] ?
      { promptFeedback, candidates: [{ finishReason, content: { parts } }] }
    : undefined;
};

export async function completeWithGemini(
  config: AiChatConfig,
  request: AiChatRequest,
  fetchFn: typeof fetch = aiFetch
): Promise<string> {
  const answer = await streamChat({
    fetchFn,
    provider: 'Gemini',
    url: `${trimTrailingSlashes(config.url || GEMINI_URL)}/models/${encodeURIComponent(config.model)}:streamGenerateContent?alt=sse`,
    headers: { 'x-goog-api-key': config.apiKey },
    body: {
      systemInstruction: { parts: [{ text: request.system }] },
      contents: [{ role: 'user', parts: [{ text: request.user }] }],
      ...(request.jsonSchema ?
        { generationConfig: { responseMimeType: 'application/json' } }
      : {}),
    },
    signal: request.signal,
    read: readAnswer,
  });

  const blockReason = recordOf(answer['promptFeedback'])['blockReason'];

  if (typeof blockReason === 'string' && blockReason) {
    throw new Error(`Gemini declined the request (${blockReason}).`);
  }

  const candidate = firstRecord(answer['candidates']);
  const reason = candidate['finishReason'];

  if (reason === 'MAX_TOKENS') {
    throw new Error('Gemini ran out of output tokens before it finished.');
  }

  const text = textsOf(candidate).join('');

  if (!text) {
    throw new Error(
      typeof reason === 'string' && reason !== 'STOP' ?
        `Gemini declined the request (${reason}).`
      : 'Gemini returned no text.'
    );
  }

  return text;
}
