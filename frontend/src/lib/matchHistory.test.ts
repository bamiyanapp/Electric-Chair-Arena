import { describe, it, expect, vi } from 'vitest';
import { prependMatch, storeMatchLocally, MAX_STORED_MATCHES } from './matchHistory';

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

  it('不正な上限では既定の上限を使い、履歴を消さない', () => {
    const existing = [{ matchId: 'a' }, { matchId: 'b' }];
    for (const max of [Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      expect(prependMatch(existing, { matchId: 'c' }, max)).toHaveLength(3);
    }
    expect(prependMatch(existing, { matchId: 'c' }, 2.9)).toHaveLength(2);
    expect(prependMatch(existing, { matchId: 'c' }, 0)).toEqual([]);
  });

  it('上限未満なら全件を保持する', () => {
    expect(prependMatch([{ matchId: 'a' }], { matchId: 'b' })).toEqual([
      { matchId: 'b' },
      { matchId: 'a' },
    ]);
  });
});

describe('storeMatchLocally', () => {
  it('localStorageへの保存に失敗しても例外を投げず、警告を出す', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    const record = {
      matchId: 'match-1', player1Id: 'p1', player2Id: 'p2', winnerId: 'p1',
      ratingDiff: 0, createdAt: '2027-01-01T00:00:00.000Z', logs: [],
    };

    expect(() => storeMatchLocally(record)).not.toThrow();
    expect(warn).toHaveBeenCalledWith('Failed to save match to local storage', expect.any(Error));

    setItem.mockRestore();
    warn.mockRestore();
  });
});
