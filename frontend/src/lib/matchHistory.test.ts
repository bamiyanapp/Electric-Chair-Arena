import { describe, it, expect } from 'vitest';
import { prependMatch, MAX_STORED_MATCHES } from './matchHistory';

// issue #535: 101件目を保存すると最古の1件が削除されることを固定する
describe('prependMatch', () => {
  it('上限を超えたら最古の試合を落とす', () => {
    const existing = Array.from({ length: MAX_STORED_MATCHES }, (_, i) => ({
      matchId: `match-${i}`,
    }));
    const result = prependMatch(existing, { matchId: 'match-new' });
    expect(result).toHaveLength(MAX_STORED_MATCHES);
    expect(result[0].matchId).toBe('match-new');
    expect(result[result.length - 1].matchId).toBe(`match-${MAX_STORED_MATCHES - 2}`);
  });

  it('上限未満なら全件を保持する', () => {
    expect(prependMatch([{ matchId: 'a' }], { matchId: 'b' })).toEqual([
      { matchId: 'b' },
      { matchId: 'a' },
    ]);
  });
});
