import { describe, it, expect } from 'vitest';
import {
  isValidGameLog,
  isValidMatchRecord,
  isValidMatchResult,
  isValidPlayer,
  parseStoredMatches,
} from './storage';

const validRecord = {
  matchId: 'match-1',
  player1Id: 'human',
  player2Id: 'ai-okano',
  winnerId: 'human',
  ratingDiff: 16,
  createdAt: '2026-12-17T00:00:00.000Z',
  logs: [],
  mode: 'human',
};

describe('storage validation (issue #527)', () => {
  it('accepts a well-formed match record and rejects malformed ones', () => {
    expect(isValidMatchRecord(validRecord)).toBe(true);
    expect(isValidMatchRecord({ ...validRecord, mode: 'invalid' })).toBe(false);
    expect(isValidMatchRecord({ ...validRecord, logs: [{ turn: '1' }] })).toBe(false);
    expect(isValidMatchRecord(null)).toBe(false);
    expect(isValidMatchRecord('match')).toBe(false);
  });

  it('parses stored matches, dropping invalid entries and the legacy mock', () => {
    const raw = JSON.stringify([
      validRecord,
      { ...validRecord, matchId: 'match-1718970000000' },
      { broken: true },
    ]);
    expect(parseStoredMatches(raw).map((m) => m.matchId)).toEqual(['match-1']);
    expect(parseStoredMatches('{"not":"an array"}')).toEqual([]);
    // 壊れたJSONでも例外にせず空として扱い、次の保存で上書きできる
    expect(parseStoredMatches('{broken json')).toEqual([]);
    expect(parseStoredMatches('')).toEqual([]);
  });

  it('validates game logs, players, and match results', () => {
    expect(isValidGameLog({
      turn: 1, isHumanSetter: true, chosenChair: 3, isShocked: false, remainingChairs: [1, 2],
    })).toBe(true);
    expect(isValidGameLog({ turn: 1 })).toBe(false);
    expect(isValidPlayer({ playerId: 'ai-okano', name: '岡野陽一風AI' })).toBe(true);
    expect(isValidPlayer({ playerId: 'ai-okano' })).toBe(false);
    expect(isValidMatchResult({
      matchId: 'match-1',
      mode: 'human',
      player1: { playerId: 'human', name: 'あなた (人間)' },
      player2: { playerId: 'ai-okano', name: '岡野陽一風AI' },
      winner: '',
      ratingDiff: 0,
      scores: { p1: 0, p2: 0 },
      shocks: { p1: 0, p2: 0 },
      logs: [],
    })).toBe(true);
    expect(isValidMatchResult({ matchId: 'match-1', mode: 'invalid' })).toBe(false);
    expect(isValidGameLog(null)).toBe(false);
    expect(isValidPlayer(null)).toBe(false);
    expect(isValidMatchResult(null)).toBe(false);
  });

  it('rejects records whose p2 score/shocks or finite numbers are missing', () => {
    const result = {
      matchId: 'match-1',
      mode: 'human',
      player1: { playerId: 'human', name: 'あなた (人間)' },
      player2: { playerId: 'ai-okano', name: '岡野陽一風AI' },
      winner: '',
      ratingDiff: 0,
      scores: { p1: 1, p2: 2 },
      shocks: { p1: 0, p2: 1 },
      logs: [],
    };
    // p2が欠けると復帰後の残り点数表示・勝敗判定が壊れるため読み捨てる
    expect(isValidMatchResult({ ...result, scores: { p1: 1 } })).toBe(false);
    expect(isValidMatchResult({ ...result, shocks: { p2: 1 } })).toBe(false);
    expect(isValidMatchResult({ ...result, ratingDiff: Number.NaN })).toBe(false);
    expect(isValidMatchRecord({ ...validRecord, ratingDiff: Number.POSITIVE_INFINITY })).toBe(false);
    expect(isValidMatchRecord({ ...validRecord, scores: { p1: 1 } })).toBe(false);
    expect(isValidGameLog({
      turn: 1, isHumanSetter: true, chosenChair: 3, isShocked: false,
      remainingChairs: [1, '2'],
    })).toBe(false);
    expect(isValidGameLog({
      turn: 1, isHumanSetter: true, chosenChair: 3, isShocked: false,
      remainingChairs: [1, 2], scores: { p1: 0 },
    })).toBe(false);
  });
});
