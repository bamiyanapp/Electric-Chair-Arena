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
