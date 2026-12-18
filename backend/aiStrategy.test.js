import { describe, it, expect } from 'vitest';
import { computeAiMove, weightedRandomChoice } from './aiStrategy.js';

// issue #528: handler.jsから抽出したAI戦略の回帰テスト。
const chairs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

describe('aiStrategy (issue #528)', () => {
  it.each(['ai-okano', 'ai-koyabu', 'ai-junior', 'ai-rule-based', 'ai-random'])(
    '%s のsetは残り椅子から重複なく設置する',
    (playerId) => {
      const move = computeAiMove(playerId, 'set', chairs, { opponentScore: 0, opponentShocks: 0 });
      expect(move.setChairs.length).toBeGreaterThan(0);
      expect(new Set(move.setChairs).size).toBe(move.setChairs.length);
      for (const c of move.setChairs) expect(chairs).toContain(c);
      expect(typeof move.reasoning).toBe('string');
    }
  );

  it.each(['ai-okano', 'ai-koyabu', 'ai-junior', 'ai-rule-based', 'ai-random'])(
    '%s のchooseは残り椅子のいずれかを選ぶ',
    (playerId) => {
      const move = computeAiMove(playerId, 'choose', chairs, { selfScore: 0 });
      expect(chairs).toContain(move.chosenChair);
    }
  );

  it('weightedRandomChoiceは合計0以下で一様ランダムにフォールバックする', () => {
    expect([1, 2, 3]).toContain(weightedRandomChoice([1, 2, 3], () => 0));
  });
});
