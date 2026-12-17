import { createMiddleware } from 'langchain';
import { ChatOpenAI } from '@langchain/openai';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { geminiModel } from './gemini-model';
import { agentSettings, assertAgentEnabled } from './runtime-settings';

export function retryableProviderError(error: any): boolean {
  if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') return false;
  const status = Number(
    error?.status ??
      error?.statusCode ??
      error?.response?.status ??
      error?.cause?.status,
  );
  return (
    [408, 429, 500, 502, 503, 504].includes(status) ||
    ['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED'].includes(error?.code) ||
    error?.name === 'APIConnectionTimeoutError'
  );
}
const openUntil = new Map<string, number>();
/** Fallback wraps ONE model call, never replays the agent/tools or partial text. */
export function providerOptions(name: string, fallbackModel: any) {
  assertAgentEnabled(name);
  const settings = agentSettings(name);
  const gemini = geminiModel(
    settings.provider === 'gemini'
      ? 'google-genai:' + settings.model
      : fallbackModel,
    false,
    settings.provider === 'gemini',
  );
  if (settings.provider !== 'openai' || !process.env.OPENAI_API_KEY?.trim())
    return { model: gemini, middleware: [] };
  const key = name + ':' + settings.model;
  const secondary = () =>
    new ChatGoogleGenerativeAI({
      model: String(gemini).replace(/^google-genai:/, ''),
      maxRetries: 0,
      disableStreaming: true,
    });
  const primary = new ChatOpenAI({
    model: settings.model,
    apiKey: process.env.OPENAI_API_KEY,
    useResponsesApi: true,
    supportsStrictToolCalling: false,
    maxRetries: 0,
    timeout: 45000,
    streaming: false,
    disableStreaming: true,
  });
  const middleware = createMiddleware({
    name: 'BoundedProviderFallback',
    wrapModelCall: async (request, handler) => {
      if (settings.fallback && (openUntil.get(key) || 0) > Date.now())
        return handler({ ...request, model: secondary() });
      try {
        return await handler(request);
      } catch (error) {
        // Abort, invalid input, access errors and arbitrary tool errors are not retried.
        if (!settings.fallback || !retryableProviderError(error)) throw error;
        openUntil.set(key, Date.now() + 60000);
        return handler({ ...request, model: secondary() });
      }
    },
  });
  return { model: primary, middleware: [middleware] };
}
