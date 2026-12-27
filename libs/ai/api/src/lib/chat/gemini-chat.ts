import { trimTrailingSlashes } from '@wepublish/utils/api';

import { AiChatConfig, AiChatRequest } from './ai-chat.model';
import { aiFetch, GEMINI_URL } from './ai-fetch';
import { firstRecord, postChatJson, recordOf } from './http-chat';

export async function completeWithGemini(
  config: AiChatConfig,
  request: AiChatRequest,
  fetchFn: typeof fetch = aiFetch
): Promise<string> {
  const answer = await postChatJson(
    fetchFn,
    'Gemini',
    `${trimTrailingSlashes(config.url || GEMINI_URL)}/models/${encodeURIComponent(config.model)}:generateContent`,
    { 'x-goog-api-key': config.apiKey },
    {
      systemInstruction: { parts: [{ text: request.system }] },
      contents: [{ role: 'user', parts: [{ text: request.user }] }],
      ...(request.jsonSchema ?
        { generationConfig: { responseMimeType: 'application/json' } }
      : {}),
    },
    request.signal
  );

  const blockReason = recordOf(answer['promptFeedback'])['blockReason'];

  if (typeof blockReason === 'string' && blockReason) {
    throw new Error(`Gemini declined the request (${blockReason}).`);
  }

  const candidate = firstRecord(answer['candidates']);

  if (candidate['finishReason'] === 'MAX_TOKENS') {
    throw new Error('Gemini ran out of output tokens before it finished.');
  }

  const parts = recordOf(candidate['content'])['parts'];
  const text = (Array.isArray(parts) ? parts : [])
    .map(recordOf)
    .flatMap(part =>
      typeof part['text'] === 'string' && part['thought'] !== true ?
        [part['text']]
      : []
    )
    .join('');

  if (!text) {
    const reason = candidate['finishReason'];

    throw new Error(
      typeof reason === 'string' && reason !== 'STOP' ?
        `Gemini declined the request (${reason}).`
      : 'Gemini returned no text.'
    );
  }

  return text;
}
