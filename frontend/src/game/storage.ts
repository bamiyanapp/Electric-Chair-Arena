import type { GameLog, MatchRecord, MatchResult, Player } from './types';

// ストレージのキーと、保存内容の検証（issue #527 フェーズ1でpage.tsxから抽出）。

export const MATCHES_STORAGE_KEY = 'electric_chair_matches';

// 進行中の試合をリロードをまたいで復元できるよう、sessionStorageに保存する際のキー。
export const ACTIVE_MATCH_STORAGE_KEY = 'electric_chair_active_match';

// 旧バージョンがlocalStorageへ保存していた架空の初期試合（issue #521）。
// 実在の試合ではないため、読み込み時に除外する。
export const LEGACY_MOCK_MATCH_ID = 'match-1718970000000';

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

// scores・shocksはp1だけでは足りない。p2が欠けたまま復帰すると、
// 残り点数の表示や勝敗判定がNaN・undefinedとの比較になる。
function isValidScorePair(value: unknown): value is { p1: number; p2: number } {
  if (!value || typeof value !== 'object') return false;
  const pair = value as Record<string, unknown>;
  return isFiniteNumber(pair.p1) && isFiniteNumber(pair.p2);
}

const isOptionalScorePair = (value: unknown): boolean =>
  value === undefined || isValidScorePair(value);

export function isValidGameLog(value: unknown): value is GameLog {
  if (!value || typeof value !== 'object') return false;
  const log = value as Record<string, unknown>;
  return (
    isFiniteNumber(log.turn) &&
    typeof log.isHumanSetter === 'boolean' &&
    isFiniteNumber(log.chosenChair) &&
    typeof log.isShocked === 'boolean' &&
    Array.isArray(log.remainingChairs) &&
    log.remainingChairs.every(isFiniteNumber) &&
    isOptionalScorePair(log.scores) &&
    isOptionalScorePair(log.shocks) &&
    (log.reasoning === undefined || typeof log.reasoning === 'string')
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
    isFiniteNumber(record.ratingDiff) &&
    typeof record.createdAt === 'string' &&
    Array.isArray(record.logs) &&
    record.logs.every(isValidGameLog) &&
    isOptionalScorePair(record.scores) &&
    isOptionalScorePair(record.shocks) &&
    (record.mode === undefined || record.mode === 'human' || record.mode === 'pvp')
  );
}

export function parseStoredMatches(raw: string): MatchRecord[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // 壊れたJSONで例外にすると、保存時にも新しい試合を保存できなくなる。
    // 読み捨てて空として扱い、次の保存で上書きできるようにする。
    return [];
  }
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
    isFiniteNumber(m.ratingDiff) &&
    isValidScorePair(m.scores) &&
    isValidScorePair(m.shocks) &&
    Array.isArray(m.logs) && m.logs.every(isValidGameLog)
  );
}
