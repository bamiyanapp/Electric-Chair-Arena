import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const requireFromHere = createRequire(import.meta.url);
const { planAiRatingUpdate, isDuplicateMatchError } = requireFromHere('./matchPersistence.js');

// issue #528: handler.jsから抽出した純粋関数の直接テスト。
describe('planAiRatingUpdate (issue #528)', () => {
  const ai = { playerId: 'ai-1', rating: 1500 };
  const human = { playerId: 'human', rating: 1500 };

  it('returns null when both players are human pseudo players', () => {
    expect(planAiRatingUpdate('p1', 'p2', 'p1', human, human)).toBeNull();
  });

  it('returns null when neither player is a human pseudo player', () => {
    expect(planAiRatingUpdate('ai-1', 'ai-2', 'ai-1', ai, ai)).toBeNull();
  });

  it('plans a positive diff when the AI beats the human', () => {
    const plan = planAiRatingUpdate('human', 'ai-1', 'ai-1', human, ai);
    expect(plan.aiPlayer).toBe(ai);
    expect(plan.isAiWinner).toBe(true);
    expect(plan.ratingDiff).toBeGreaterThan(0);
  });

  it('plans a negative diff when the AI loses and zero-ish on a draw', () => {
    const loss = planAiRatingUpdate('ai-1', 'human', 'human', ai, human);
    expect(loss.isAiWinner).toBe(false);
    expect(loss.ratingDiff).toBeLessThan(0);
    const draw = planAiRatingUpdate('ai-1', 'human', 'draw', ai, human);
    expect(draw.ratingDiff).toBe(0);
  });
});

describe('isDuplicateMatchError (issue #528)', () => {
  it('detects ConditionalCheckFailedException', () => {
    expect(isDuplicateMatchError({ name: 'ConditionalCheckFailedException' })).toBe(true);
  });

  it('detects a cancelled transaction with a conditional check failure', () => {
    expect(isDuplicateMatchError({
      name: 'TransactionCanceledException',
      CancellationReasons: [{ Code: 'None' }, { Code: 'ConditionalCheckFailed' }],
    })).toBe(true);
  });

  it('rejects other errors', () => {
    expect(isDuplicateMatchError(new Error('boom'))).toBe(false);
    expect(isDuplicateMatchError(null)).toBe(false);
    expect(isDuplicateMatchError({
      name: 'TransactionCanceledException',
      CancellationReasons: [{ Code: 'None' }],
    })).toBe(false);
  });
});
