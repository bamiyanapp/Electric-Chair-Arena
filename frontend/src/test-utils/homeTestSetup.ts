// HomeContentの結合テスト（src/app/page.*.test.tsx）で共有するモックと前後処理。
// vi.mockは巻き上げの都合で、各テストファイルの先頭に書く。
import { vi, beforeEach, afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import * as navigation from 'next/navigation';

export type FetchUrl = string | Request | URL;

export const originalSetTimeout = global.setTimeout;
export const mockGet = vi.fn();
export const mockPush = vi.fn();

// localStorage・sessionStorageのモック。
function createStorageMock() {
  const store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] || null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value;
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key];
    }),
  };
}

export function setupHomeTest(): void {
  beforeEach(() => {
    Object.defineProperty(window, 'localStorage', { value: createStorageMock(), writable: true });
    Object.defineProperty(window, 'sessionStorage', { value: createStorageMock(), writable: true });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (global as any).setTimeout = (cb: any, ms?: number, ...args: any[]) => {
      if (ms === 1500) {
        cb(...args);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return {} as any;
      }
      return originalSetTimeout(cb, ms, ...args);
    };

    mockGet.mockReset().mockReturnValue(null);
    mockPush.mockReset().mockImplementation((url: string) => {
      if (url.includes('view=')) {
        const viewMatch = url.match(/view=([^&]+)/);
        if (viewMatch) {
          mockGet.mockReturnValue(viewMatch[1]);
        }
      } else {
        mockGet.mockReturnValue(null);
      }
    });
    
    vi.mocked(navigation.useRouter).mockReturnValue({
      push: mockPush,
      replace: vi.fn(),
      prefetch: vi.fn(),
      back: vi.fn(),
      forward: vi.fn(),
      refresh: vi.fn(),
      bfcacheId: 'test-bfcache-id',
    });
    vi.mocked(navigation.useSearchParams).mockReturnValue({
      get: mockGet,
      getAll: vi.fn(),
      has: vi.fn(),
      forEach: vi.fn(),
      entries: vi.fn(),
      keys: vi.fn(),
      values: vi.fn(),
      toString: vi.fn().mockReturnValue(''),
      size: 0,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    vi.mocked(navigation.usePathname).mockReturnValue('/');

    window.Audio = vi.fn().mockImplementation(function () {
      return {
        play: vi.fn().mockRejectedValue(new Error('play error')),
      };
    }) as unknown as typeof Audio;

    global.fetch = vi.fn((url: FetchUrl) => {
      const urlStr = url.toString();
      if (urlStr.includes('get-matches')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ 
            matches: [
              {
                matchId: 'test-match-1',
                player1Id: 'human',
                player2Id: 'ai-okano',
                winnerId: 'human',
                ratingDiff: 10,
                createdAt: new Date().toISOString(),
                logs: [
                  { turn: 1, isHumanSetter: true, chosenChair: 1, isShocked: false, remainingChairs: [2,3,4,5], scores: { p1: 0, p2: 1 }, shocks: { p1: 0, p2: 0 } },
                  { turn: 2, isHumanSetter: false, chosenChair: 2, isShocked: true, remainingChairs: [3,4,5], scores: { p1: 0, p2: 1 }, shocks: { p1: 1, p2: 0 } }
                ]
              }
            ] 
          })
        } as Response);
      }
      if (urlStr.includes('ai-move')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ chosenChair: 1, setChairs: [2] })
        } as Response);
      }
      if (urlStr.includes('generate-commentary')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ commentary: 'テスト実況' })
        } as Response);
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response);
    });
  });

  afterEach(() => {
    global.setTimeout = originalSetTimeout;
    vi.restoreAllMocks();
    cleanup();
  });
}
