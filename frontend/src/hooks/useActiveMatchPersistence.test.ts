import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useActiveMatchPersistence } from './useActiveMatchPersistence';
import { ACTIVE_MATCH_STORAGE_KEY } from '@/game/storage';
import type { MatchResult } from '@/game/types';

// issue #527 フェーズ4: page.tsxから抽出したuseActiveMatchPersistenceの
// 直接テスト。進行中の試合の保存・復帰候補の提示・破棄を固定する。
const player = (playerId: string, name: string) => ({
  playerId,
  name,
  type: 'human',
  rating: 1500,
  winCount: 0,
  matchCount: 0,
});

const activeMatch: MatchResult = {
  matchId: 'match-1',
  mode: 'human',
  player1: player('human', 'あなた'),
  player2: player('ai-random', 'ランダムAI'),
  winner: '',
  ratingDiff: 0,
  scores: { p1: 0, p2: 0 },
  shocks: { p1: 0, p2: 0 },
  logs: [],
};

describe('useActiveMatchPersistence', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('進行中の試合を保存し、決着したら消す', () => {
    const { rerender } = renderHook(
      ({ match }: { match: MatchResult | null }) => useActiveMatchPersistence(match),
      { initialProps: { match: activeMatch } }
    );
    expect(JSON.parse(sessionStorage.getItem(ACTIVE_MATCH_STORAGE_KEY) ?? 'null')).toEqual(
      activeMatch
    );

    rerender({ match: { ...activeMatch, winner: 'human' } });
    expect(sessionStorage.getItem(ACTIVE_MATCH_STORAGE_KEY)).toBeNull();
  });

  it('保存済みの進行中の試合を復帰候補として提示し、保存用effectで消さない', () => {
    sessionStorage.setItem(ACTIVE_MATCH_STORAGE_KEY, JSON.stringify(activeMatch));
    const { result } = renderHook(() => useActiveMatchPersistence(null));
    expect(result.current.resumableMatch).toEqual(activeMatch);
    // 復帰確認待ちの間、matchResult=nullでも保存分は残る
    expect(sessionStorage.getItem(ACTIVE_MATCH_STORAGE_KEY)).not.toBeNull();

    let consumed: MatchResult | null = null;
    act(() => {
      consumed = result.current.consumeResumableMatch();
    });
    expect(consumed).toEqual(activeMatch);
    expect(result.current.resumableMatch).toBeNull();
  });

  it('復帰候補を破棄すると保存分も消える', () => {
    sessionStorage.setItem(ACTIVE_MATCH_STORAGE_KEY, JSON.stringify(activeMatch));
    const { result } = renderHook(() => useActiveMatchPersistence(null));
    act(() => result.current.discardResumableMatch());
    expect(result.current.resumableMatch).toBeNull();
    expect(sessionStorage.getItem(ACTIVE_MATCH_STORAGE_KEY)).toBeNull();
  });

  it('決着済み・壊れた保存分は復帰候補にせず消す', () => {
    sessionStorage.setItem(
      ACTIVE_MATCH_STORAGE_KEY,
      JSON.stringify({ ...activeMatch, winner: 'human' })
    );
    const { result } = renderHook(() => useActiveMatchPersistence(null));
    expect(result.current.resumableMatch).toBeNull();
    expect(sessionStorage.getItem(ACTIVE_MATCH_STORAGE_KEY)).toBeNull();
  });
});
