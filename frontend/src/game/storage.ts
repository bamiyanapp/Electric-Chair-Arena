import type { GameLog, MatchRecord, MatchResult, Player } from './types';

// ストレージのキーと、保存内容の検証（issue #527 フェーズ1でpage.tsxから抽出）。

export const MATCHES_STORAGE_KEY = 'electric_chair_matches';

// 進行中の試合をリロードをまたいで復元できるよう、sessionStorageに保存する際のキー。
export const ACTIVE_MATCH_STORAGE_KEY = 'electric_chair_active_match';

// 旧バージョンがlocalStorageへ保存していた架空の初期試合（issue #521）。
// 実在の試合ではないため、読み込み時に除外する。
export const LEGACY_MOCK_MATCH_ID = 'match-1718970000000';

export function isValidGameLog(value: unknown): value is GameLog {
  if (!value || typeof value !== 'object') return false;
  const log = value as Record<string, unknown>;
  return (
    typeof log.turn === 'number' &&
    typeof log.isHumanSetter === 'boolean' &&
    typeof log.chosenChair === 'number' &&
    typeof log.isShocked === 'boolean' &&
    Array.isArray(log.remainingChairs)
  );
}

// localStorageの内容は手動編集や旧スキーマとの混在で壊れている可能性があるため、
// 表示へ渡す前に構造を検証し、壊れた要素は読み捨てる。
export function isValidMatchRecord(value: unknown): value is MatchRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.matchId === 'string' &&
    typeof record.player1Id === 'string' &&
    typeof record.player2Id === 'string' &&
    typeof record.winnerId === 'string' &&
    typeof record.ratingDiff === 'number' &&
    typeof record.createdAt === 'string' &&
    Array.isArray(record.logs) &&
    record.logs.every(isValidGameLog) &&
    (record.mode === undefined || record.mode === 'human' || record.mode === 'pvp')
  );
}

export function parseStoredMatches(raw: string): MatchRecord[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isValidMatchRecord).filter((m) => m.matchId !== LEGACY_MOCK_MATCH_ID);
}

// sessionStorageの内容は手動編集や旧スキーマとの混在で壊れている可能性があるため、
// 復帰処理に使う前に構造を検証する。
export function isValidPlayer(value: unknown): value is Player {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return typeof p.playerId === 'string' && typeof p.name === 'string';
}

export function isValidMatchResult(value: unknown): value is MatchResult {
  if (!value || typeof value !== 'object') return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m.matchId === 'string' &&
    (m.mode === 'human' || m.mode === 'pvp') &&
    isValidPlayer(m.player1) && isValidPlayer(m.player2) &&
    typeof m.winner === 'string' &&
    !!m.scores && typeof (m.scores as Record<string, unknown>).p1 === 'number' &&
    !!m.shocks && typeof (m.shocks as Record<string, unknown>).p1 === 'number' &&
    Array.isArray(m.logs) && m.logs.every(isValidGameLog)
  );
}
