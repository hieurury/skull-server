import { EventEmitter } from 'node:events';
import { AppController } from './app.controller';

function setup(initialChunk = false) {
  let runSignal: AbortSignal | undefined;
  const response = Object.assign(new EventEmitter(), {
    writableEnded: false,
    setHeader: jest.fn(),
    flushHeaders: jest.fn(),
    write: jest.fn(),
    end: jest.fn(function (this: any) {
      this.writableEnded = true;
    }),
  });
  const appService = {
    streamAgent: jest.fn(async function* (
      _prompt,
      _history,
      _user,
      signal: AbortSignal,
    ) {
      runSignal = signal;
      if (initialChunk)
        yield { type: 'chunk', content: 'Started', agentName: 'handy' };
      await new Promise<void>((resolve) => {
        if (signal.aborted) resolve();
        else signal.addEventListener('abort', () => resolve(), { once: true });
      });
    }),
  };
  const controller = new AppController(appService as any, {} as any);
  const running = controller.streamAgent(
    { user: { sub: 'account', userId: 'user', permission_level: 3 } },
    { prompt: 'test' },
    response,
  );
  return { response, running, signal: () => runSignal };
}
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('aborts the underlying run on first response timeout and cleans up listeners', async () => {
  const test = setup();
  await jest.advanceTimersByTimeAsync(45_000);
  await test.running;
  expect(test.signal()?.aborted).toBe(true);
  expect(test.response.end).toHaveBeenCalledTimes(1);
  expect(test.response.listenerCount('close')).toBe(0);
  expect(jest.getTimerCount()).toBe(0);
});
it('aborts when the client disconnects', async () => {
  const test = setup();
  await jest.advanceTimersByTimeAsync(0);
  test.response.emit('close');
  await test.running;
  expect(test.signal()?.aborted).toBe(true);
  expect(jest.getTimerCount()).toBe(0);
});
it('still enforces the total deadline after receiving the first text', async () => {
  const test = setup(true);
  await jest.advanceTimersByTimeAsync(180_000);
  await test.running;
  expect(test.signal()?.aborted).toBe(true);
  expect(test.response.end).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
});
