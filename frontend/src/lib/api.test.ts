import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  fetchAiMove,
  fetchCommentaryText,
  fetchLeaderboardData,
  fetchMatchesData,
  fetchPlayersData,
  getApiUrl,
  saveMatchRecord,
} from './api';
import type { MatchRecord } from '@/game/types';

const fetchMock = vi.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

const okJson = (data: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(data),
});

describe('lib/api (issue #527 フェーズ2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.com/dev';
  });

  afterEach(() => {
    delete process.env.NEXT_PUBLIC_API_URL;
  });

  it('getApiUrlは環境変数を返す', () => {
    expect(getApiUrl()).toBe('https://api.example.com/dev');
  });

  it('fetchCommentaryTextは実況文を返し、失敗時は例外を投げる', async () => {
    fetchMock.mockResolvedValueOnce(okJson({ commentary: '実況です' }));
    const state = {
      scores: { p1: 1, p2: 2 },
      shocks: { p1: 0, p2: 1 },
      remainingChairs: [1, 2],
      winner: '',
    };
    const action = { isHumanSetter: true, chosenChair: 1, isShocked: false };
    await expect(fetchCommentaryText(state, action)).resolves.toBe('実況です');
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.example.com/dev/generate-commentary');

    fetchMock.mockResolvedValueOnce(okJson({}, 500));
    await expect(fetchCommentaryText(state, action)).rejects.toThrow(
      'commentary fetch failed: 500'
    );
  });

  it('fetchAiMoveは成功時にisFallback: falseを付ける', async () => {
    fetchMock.mockResolvedValue(okJson({ setChairs: [3], chosenChair: 2 }));
    await expect(fetchAiMove('ai-nash', 'choose', [1, 2, 3])).resolves.toEqual({
      setChairs: [3],
      chosenChair: 2,
      isFallback: false,
    });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({ aiPlayerId: 'ai-nash', role: 'choose', remainingChairs: [1, 2, 3] });
  });

  it('fetchAiMoveは失敗時に残り椅子からランダムへフォールバックする', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    const move = await fetchAiMove('ai-nash', 'set', [4, 5]);
    expect(move.isFallback).toBe(true);
    expect([4, 5]).toContain(move.setChairs?.[0]);
    expect([4, 5]).toContain(move.chosenChair);
  });

  it('一覧系はdegradedを真偽値へ正規化し、失敗時はnullを返す', async () => {
    fetchMock
      .mockResolvedValueOnce(okJson({ matches: [{ matchId: 'm1' }], degraded: true }))
      .mockResolvedValueOnce(okJson({ players: [] }))
      .mockResolvedValueOnce(okJson({}, 503));
    await expect(fetchMatchesData()).resolves.toEqual({
      matches: [{ matchId: 'm1' }],
      degraded: true,
    });
    await expect(fetchPlayersData()).resolves.toEqual({ players: [], degraded: false });
    await expect(fetchLeaderboardData()).resolves.toBeNull();
  });

  it('saveMatchRecordはレーティング変動を取り出し、失敗時はnullを返す', async () => {
    const record = { matchId: 'm1' } as MatchRecord;
    fetchMock.mockResolvedValueOnce(okJson({ match: { aiRatingDiff: -12 } }));
    await expect(saveMatchRecord(record, true)).resolves.toEqual({ aiRatingDiff: -12 });

    fetchMock.mockResolvedValueOnce(okJson({}, 500));
    await expect(saveMatchRecord(record, true)).resolves.toBeNull();

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(saveMatchRecord(record)).resolves.toBeNull();
  });
  it('応答の形が崩れていても空・nullへ寄せて落ちない（issue #589）', async () => {
    const state = { scores: { p1: 0, p2: 0 }, shocks: { p1: 0, p2: 0 }, remainingChairs: [1], winner: '' };
    const action = { isHumanSetter: true, chosenChair: 1, isShocked: false };
    fetchMock.mockResolvedValueOnce(okJson(null));
    await expect(fetchCommentaryText(state, action)).resolves.toBe('');

    fetchMock.mockResolvedValueOnce(okJson({ matches: { matchId: 'm1' }, degraded: 'yes' }));
    await expect(fetchMatchesData()).resolves.toEqual({ matches: [], degraded: false });

    fetchMock.mockResolvedValueOnce(okJson({ match: { aiRatingDiff: Number.POSITIVE_INFINITY } }));
    await expect(saveMatchRecord({ matchId: 'm1' } as MatchRecord, true)).resolves.toEqual({});
  });
});

// issue #526: 応答が返らない場合に、所定時間後に呼び出し側の失敗経路へ進むことを
// 6つのAPIすべてで固定する
describe('lib/api タイムアウト (issue #526)', () => {
  // 実際のfetchと同じく、中断されるまで解決しないPromise
  const pendingUntilAbort = (signal?: AbortSignal | null) =>
    new Promise<never>((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });

  const state = { scores: { p1: 0, p2: 0 }, shocks: { p1: 0, p2: 0 }, remainingChairs: [1], winner: '' };
  const action = { isHumanSetter: true, chosenChair: 1, isShocked: false };
  const record = { matchId: 'm1' } as MatchRecord;

  // 呼び出し側（page.tsx）は、例外・null・isFallbackのいずれかで縮退する
  const cases: [string, number, () => Promise<unknown>, unknown][] = [
    ['ai-move', 8000, () => fetchAiMove('ai-nash', 'set', [4]), { setChairs: [4], chosenChair: 4, isFallback: true }],
    ['generate-commentary', 8000, () => fetchCommentaryText(state, action), 'rejected'],
    ['get-matches', 8000, () => fetchMatchesData(), 'rejected'],
    ['get-players', 8000, () => fetchPlayersData(), 'rejected'],
    ['get-leaderboard', 8000, () => fetchLeaderboardData(), 'rejected'],
    ['save-match', 10000, () => saveMatchRecord(record, true), null],
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    fetchMock.mockReset();
  });

  const expectFallbackAfter = async (timeoutMs: number, call: () => Promise<unknown>, expected: unknown) => {
    const settled = vi.fn();
    call().then(settled, () => settled('rejected'));

    await vi.advanceTimersByTimeAsync(timeoutMs - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith(expected);
  };

  it.each(cases)('%s は応答が返らなければ %i ms後にフォールバックへ進む', async (_name, timeoutMs, call, expected) => {
    fetchMock.mockImplementation((_url: string, init: RequestInit) => pendingUntilAbort(init.signal));
    await expectFallbackAfter(timeoutMs, call, expected);
  });

  it.each(cases)('%s は本文の受信が止まっても %i ms後にフォールバックへ進む', async (_name, timeoutMs, call, expected) => {
    fetchMock.mockImplementation((_url: string, init: RequestInit) =>
      Promise.resolve({ ok: true, status: 200, json: () => pendingUntilAbort(init.signal) })
    );
    await expectFallbackAfter(timeoutMs, call, expected);
  });
});
