import { describe, it, expect } from 'vitest';
import { appendTurn, applyTurn, buildOpponentHistory, createMatch, getCurrentRemainingChairs, resolveWinner } from './engine';
import type { MatchResult } from './types';

const baseMatch: MatchResult = {
  matchId: 'match-1',
  mode: 'human',
  player1: { playerId: 'human', name: 'あなた (人間)', type: 'human', rating: 1500, winCount: 0, matchCount: 0 },
  player2: { playerId: 'ai-okano', name: '岡野陽一風AI', type: 'personality', rating: 1550, winCount: 0, matchCount: 0 },
  winner: '',
  ratingDiff: 0,
  scores: { p1: 0, p2: 0 },
  shocks: { p1: 0, p2: 0 },
  logs: [],
};

describe('applyTurn (issue #527)', () => {
  it('adds the chair number to the chooser score on a safe turn', () => {
    const next = applyTurn(
      { scores: { p1: 10, p2: 5 }, shocks: { p1: 0, p2: 1 }, remainingChairs: [1, 2, 3] },
      { chooser: 'p1', chosenChair: 3, isShocked: false }
    );
    expect(next.scores).toEqual({ p1: 13, p2: 5 });
    expect(next.shocks).toEqual({ p1: 0, p2: 1 });
    expect(next.remainingChairs).toEqual([1, 2]);
  });

  it('resets the chooser score and increments shocks on a shocked turn', () => {
    const next = applyTurn(
      { scores: { p1: 10, p2: 5 }, shocks: { p1: 0, p2: 1 }, remainingChairs: [1, 2, 3] },
      { chooser: 'p2', chosenChair: 2, isShocked: true }
    );
    expect(next.scores).toEqual({ p1: 10, p2: 0 });
    expect(next.shocks).toEqual({ p1: 0, p2: 2 });
    expect(next.remainingChairs).toEqual([1, 3]);
  });

  it('does not mutate the input state', () => {
    const state = { scores: { p1: 0, p2: 0 }, shocks: { p1: 0, p2: 0 }, remainingChairs: [1, 2] };
    applyTurn(state, { chooser: 'p1', chosenChair: 1, isShocked: false });
    expect(state.scores).toEqual({ p1: 0, p2: 0 });
    expect(state.remainingChairs).toEqual([1, 2]);
  });
});

describe('getCurrentRemainingChairs', () => {
  it('returns all chairs before the first turn and the last log chairs afterwards', () => {
    expect(getCurrentRemainingChairs(baseMatch)).toHaveLength(12);
    const played: MatchResult = {
      ...baseMatch,
      logs: [{
        turn: 1, isHumanSetter: true, chosenChair: 12, isShocked: false,
        remainingChairs: [1, 2, 3],
      }],
    };
    expect(getCurrentRemainingChairs(played)).toEqual([1, 2, 3]);
  });
});

describe('buildOpponentHistory', () => {
  it('extracts human chooser actions and revealed setter actions', () => {
    const played: MatchResult = {
      ...baseMatch,
      logs: [
        { turn: 1, isHumanSetter: true, chosenChair: 12, isShocked: true, remainingChairs: [1, 2, 3] },
        { turn: 2, isHumanSetter: false, chosenChair: 3, isShocked: false, remainingChairs: [1, 2] },
        { turn: 3, isHumanSetter: true, chosenChair: 2, isShocked: false, remainingChairs: [1] },
      ],
    };
    const history = buildOpponentHistory(played);
    expect(history.setterActions).toHaveLength(1);
    expect(history.setterActions[0].chosenChair).toBe(12);
    expect(history.chooserActions).toEqual([{ chosenChair: 3, availableChairs: [1, 2, 3] }]);
  });
});

describe('resolveWinner', () => {
  const ids = { p1: 'p1', p2: 'p2' };
  it('returns empty while the match is undecided', () => {
    expect(resolveWinner({ p1: 10, p2: 5 }, { p1: 0, p2: 0 }, 5, ids)).toBe('');
  });
  it('decides by score, shocks, remaining chairs, and draw', () => {
    expect(resolveWinner({ p1: 40, p2: 5 }, { p1: 0, p2: 0 }, 5, ids)).toBe('p1');
    expect(resolveWinner({ p1: 0, p2: 5 }, { p1: 3, p2: 0 }, 5, ids)).toBe('p2');
    expect(resolveWinner({ p1: 20, p2: 10 }, { p1: 0, p2: 0 }, 1, ids)).toBe('p1');
    expect(resolveWinner({ p1: 10, p2: 10 }, { p1: 1, p2: 0 }, 1, ids)).toBe('p2');
    expect(resolveWinner({ p1: 10, p2: 10 }, { p1: 0, p2: 0 }, 1, ids)).toBe('draw');
  });
});

describe('createMatch / appendTurn', () => {
  it('開始直後の試合を、モードが分かるmatchIdで作る', () => {
    const match = createMatch('pvp', baseMatch.player1, baseMatch.player2);
    expect(match.matchId.startsWith('match-pvp-')).toBe(true);
    expect(match).toMatchObject({ mode: 'pvp', winner: '', scores: { p1: 0, p2: 0 }, logs: [] });
  });

  it('確定前の次状態を反映し、元の試合は書き換えない', () => {
    const match = createMatch('human', baseMatch.player1, baseMatch.player2);
    const newLog = { turn: 1, isHumanSetter: true, chosenChair: 2, isShocked: false, remainingChairs: [1, 3] };
    const next = appendTurn(match, {
      winner: 'human',
      newScores: { p1: 0, p2: 2 },
      newShocks: { p1: 0, p2: 0 },
      newLog,
    });
    expect(next).toMatchObject({ winner: 'human', scores: { p1: 0, p2: 2 }, logs: [newLog] });
    expect(match.logs).toEqual([]);
  });
});
