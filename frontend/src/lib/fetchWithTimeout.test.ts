import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchWithTimeout, API_TIMEOUT_MS } from './fetchWithTimeout';

// issue #526: 応答が返らないfetchが、所定時間後に失敗経路へ進むことを固定する
describe('fetchWithTimeout', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('応答が返らなければタイムアウトで例外になる', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError'))
            );
          })
      )
    );
    const promise = fetchWithTimeout('https://example.com/ai-move', { method: 'POST' });
    const assertion = expect(promise).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS);
    await assertion;
  });

  it('時間内に応答が返ればそのまま返す', async () => {
    const response = new Response('ok');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    await expect(fetchWithTimeout('https://example.com/get-players')).resolves.toBe(response);
  });

  it('呼び出し側のsignalで中断できる（上書きで捨てない）', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError'))
            );
          })
      )
    );
    const caller = new AbortController();
    const promise = fetchWithTimeout('https://example.com/ai-move', { signal: caller.signal });
    const assertion = expect(promise).rejects.toThrow();
    caller.abort();
    await assertion;
  });

  it('不正なタイムアウト値は既定値へ寄せ、即時中断しない', async () => {
    vi.useFakeTimers();
    const response = new Response('ok');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    await expect(
      fetchWithTimeout('https://example.com/get-players', {}, Number.NaN)
    ).resolves.toBe(response);
    await expect(
      fetchWithTimeout('https://example.com/get-players', {}, 0)
    ).resolves.toBe(response);
  });
});
