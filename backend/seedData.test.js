import { describe, it, expect } from 'vitest';
import { initialPlayers, initialMatches } from './seedData.js';

// 初期データ（AIプレイヤー・過去の試合履歴）の整合性テスト（#589）。
// 空テーブル・取得失敗時のフォールバック表示（repository.js）と
// seed投入（seed.js）の両方がこのデータに依存するため、参照切れや
// 勝者・スコアの矛盾が入らないよう固定する。

describe('seedData.initialPlayers', () => {
  it('playerIdが重複せず、AIの種類ごとに1体ずつ揃っている', () => {
    const ids = initialPlayers.map((p) => p.playerId);
    expect(new Set(ids).size).toBe(ids.length);
    const types = initialPlayers.map((p) => p.type);
    expect(types.filter((t) => t === 'random')).toHaveLength(1);
    expect(types.filter((t) => t === 'rule_based')).toHaveLength(1);
    expect(types.filter((t) => t === 'nash')).toHaveLength(1);
    expect(types.filter((t) => t === 'personality').length).toBeGreaterThanOrEqual(1);
  });

  it('レーティング・勝数・試合数が妥当な範囲にある', () => {
    for (const player of initialPlayers) {
      expect(player.name).toBeTruthy();
      expect(player.rating).toBeGreaterThan(0);
      expect(player.winCount).toBeGreaterThanOrEqual(0);
      expect(player.winCount).toBeLessThanOrEqual(player.matchCount);
      expect(Number.isNaN(Date.parse(player.updatedAt))).toBe(false);
    }
  });
});

describe('seedData.initialMatches', () => {
  it('対戦者・勝者が初期プレイヤーへの参照で、勝者は対戦者のどちらかである', () => {
    const ids = new Set(initialPlayers.map((p) => p.playerId));
    const matchIds = initialMatches.map((m) => m.matchId);
    expect(new Set(matchIds).size).toBe(matchIds.length);
    for (const match of initialMatches) {
      expect(ids.has(match.player1Id)).toBe(true);
      expect(ids.has(match.player2Id)).toBe(true);
      expect(match.player1Id).not.toBe(match.player2Id);
      expect([match.player1Id, match.player2Id]).toContain(match.winnerId);
      expect(Number.isNaN(Date.parse(match.createdAt))).toBe(false);
    }
  });

  it('最終スコアは勝者の方が高く、ログの最終スコアと一致する', () => {
    for (const match of initialMatches) {
      const winnerScore = match.winnerId === match.player1Id ? match.scores.p1 : match.scores.p2;
      const loserScore = match.winnerId === match.player1Id ? match.scores.p2 : match.scores.p1;
      expect(winnerScore).toBeGreaterThan(loserScore);
      const lastLog = match.logs[match.logs.length - 1];
      expect(lastLog.scores).toEqual(match.scores);
      expect(lastLog.shocks).toEqual(match.shocks);
      // ターンは1から連番で、選んだ椅子が感電椅子なら感電として記録される
      match.logs.forEach((log, index) => {
        expect(log.turn).toBe(index + 1);
        expect(log.isShocked).toBe(log.shockedChairs.includes(log.chosenChair));
        if (log.isShocked) expect(log.scoreGained).toBe(0);
      });
    }
  });
});
