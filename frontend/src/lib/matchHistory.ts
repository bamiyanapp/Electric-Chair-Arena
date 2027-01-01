import { MATCHES_STORAGE_KEY, parseStoredMatches } from '@/game/storage';
import type { MatchRecord, MatchResult } from '@/game/types';

// issue #535: localStorageの試合履歴が上限なく増え続ける問題への対応。
// 保存時に最新MAX_STORED_MATCHES件へ切り詰める。既に上限を超えている
// 場合も、次回の保存時に切り詰められる。
export const MAX_STORED_MATCHES = 100;

export function prependMatch<T>(
  matches: T[],
  record: T,
  max: number = MAX_STORED_MATCHES
): T[] {
  // 不正な上限（NaN・無限大・負数）では履歴を全消し・末尾切り落としに
  // ならないよう既定の上限へ寄せ、小数は切り捨てる。
  const limit =
    Number.isFinite(max) && max >= 0 ? Math.floor(max) : MAX_STORED_MATCHES;
  return [record, ...matches].slice(0, limit);
}

// 保存・送信用の試合記録へ変換する。
export function toMatchRecord(match: MatchResult): MatchRecord {
  return {
    matchId: match.matchId,
    player1Id: match.player1.playerId,
    player2Id: match.player2.playerId,
    winnerId: match.winner,
    ratingDiff: match.ratingDiff,
    createdAt: new Date().toISOString(),
    logs: match.logs,
    scores: match.scores,
    shocks: match.shocks,
    mode: match.mode,
  };
}

// localStorageの試合履歴を読む。読み出しの失敗は呼び出し側で扱う。
export function readStoredMatches(): MatchRecord[] {
  const localMatches = localStorage.getItem(MATCHES_STORAGE_KEY);
  return localMatches ? parseStoredMatches(localMatches) : [];
}

// localStorageへ保存する（最新100件まで。issue #535）。失敗しても例外は投げない。
export function storeMatchLocally(record: MatchRecord): void {
  try {
    localStorage.setItem(MATCHES_STORAGE_KEY, JSON.stringify(prependMatch(readStoredMatches(), record)));
  } catch (e) {
    console.warn('Failed to save match to local storage', e);
  }
}
