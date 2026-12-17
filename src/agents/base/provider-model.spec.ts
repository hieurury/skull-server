import { providerOptions, retryableProviderError } from './provider-model';
import { cacheAgentSettings, defaultSettings } from './runtime-settings';
import { ChatOpenAI } from '@langchain/openai';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
afterEach(() => {
  process.env.OPENAI_API_KEY = '';
  cacheAgentSettings(defaultSettings('handy'));
});
it('uses Gemini without OpenAI credentials and honors paused agents', () => {
  process.env.OPENAI_API_KEY = '';
  expect(
    providerOptions('handy', 'google-genai:gemini-3.1-flash-lite').model,
  ).toContain('gemini-');
  cacheAgentSettings({ ...defaultSettings('handy'), enabled: false });
  expect(() =>
    providerOptions('handy', 'google-genai:gemini-3.1-flash-lite'),
  ).toThrow('tạm nghỉ');
});
it('falls back once per failed model call, preserves messages/tools and never invokes tools itself', async () => {
  process.env.OPENAI_API_KEY = 'qa-not-a-real-key';
  process.env.GOOGLE_API_KEY = 'qa-not-a-real-google-key';
  const options = providerOptions(
    'handy',
    'google-genai:gemini-3.1-flash-lite',
  );
  expect(options.model).toBeInstanceOf(ChatOpenAI);
  const request = {
    model: options.model,
    messages: ['history', 'tool-result'],
    tools: ['calendar'],
  };
  const handler = jest
    .fn()
    .mockRejectedValueOnce({ status: 503 })
    .mockResolvedValueOnce('ok');
  const result = await (options.middleware[0] as any).wrapModelCall(
    request,
    handler,
  );
  expect(result).toBe('ok');
  expect(handler).toHaveBeenCalledTimes(2);
  expect(handler.mock.calls[1][0].model).toBeInstanceOf(ChatGoogleGenerativeAI);
  expect(handler.mock.calls[1][0].messages).toBe(request.messages);
  expect(handler.mock.calls[1][0].tools).toBe(request.tools);
});
it('does not retry abort, permission, schema or arbitrary tool errors', () => {
  for (const value of [
    { status: 401 },
    { status: 403 },
    { status: 400 },
    { status: 404 },
    { name: 'AbortError', status: 503 },
    new Error('tool failed'),
  ])
    expect(retryableProviderError(value)).toBe(false);
  expect(retryableProviderError({ status: 429 })).toBe(true);
});
