import { describe, it, expect } from 'vitest';
import { GAME_RULES } from './rules';
import { applyTurn, resolveWinner } from '@/game/engine';
import fixture from '../../../shared-fixtures/game-scenarios.json';

// バックエンド（backend/matchReplay.test.js）と共有する共通フィクスチャで、
// ルール定数・ターン適用・勝敗判定が両実装で一致することを検証する
// （issue #529）。片方の定数や判定だけを変更すると、どちらかのテストが失敗する。
describe('game rules parity with the backend (issue #529)', () => {
  it('rule constants match the shared fixture', () => {
    expect(GAME_RULES.TOTAL_CHAIRS).toBe(fixture.rules.TOTAL_CHAIRS);
    expect(GAME_RULES.WINNING_SCORE).toBe(fixture.rules.WINNING_SCORE);
    expect(GAME_RULES.MAX_SHOCKS).toBe(fixture.rules.MAX_SHOCKS);
    expect(GAME_RULES.MIN_CHAIRS_TO_END).toBe(fixture.rules.MIN_CHAIRS_TO_END);
  });

  it.each(fixture.scenarios.map((s) => [s.name, s] as const))(
    'applyTurn + resolveWinner agree on the shared scenario: %s',
    (_name, scenario) => {
      let state = {
        scores: { p1: 0, p2: 0 },
        shocks: { p1: 0, p2: 0 },
        remainingChairs: Array.from({ length: fixture.rules.TOTAL_CHAIRS }, (_, i) => i + 1),
      };
      for (const turn of scenario.turns) {
        state = applyTurn(state, {
          chooser: turn.chooser as 'p1' | 'p2',
          chosenChair: turn.chosenChair,
          isShocked: turn.isShocked,
        });
      }
      expect(state.scores).toEqual(scenario.expected.scores);
      expect(state.shocks).toEqual(scenario.expected.shocks);
      expect(
        resolveWinner(state.scores, state.shocks, state.remainingChairs.length, { p1: 'p1', p2: 'p2' })
      ).toBe(scenario.expected.winner);
    }
  );
});
