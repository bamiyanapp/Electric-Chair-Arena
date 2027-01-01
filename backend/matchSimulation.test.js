import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import { readFileSync } from 'fs';

const requireFromHere = createRequire(import.meta.url);
const { resolveStartMatchWinner } = requireFromHere('./matchSimulation.js');
const { computeEloDiff, isHumanPseudoPlayerId, makeHumanPseudoPlayer } =
  requireFromHere('./repository.js');

// issue #528: handler.jsから抽出した純粋関数の直接テスト
describe('resolveStartMatchWinner', () => {
  const p1 = { playerId: 'p1' };
  const p2 = { playerId: 'p2' };

  it('感電上限・勝利スコアで勝者を決める', () => {
    expect(resolveStartMatchWinner(p1, p2, { p1: 0, p2: 0 }, { p1: 3, p2: 0 })).toBe('p2');
    expect(resolveStartMatchWinner(p1, p2, { p1: 40, p2: 0 }, { p1: 0, p2: 0 })).toBe('p1');
  });

  it('椅子残り時はスコア、次に感電数の少なさで決める', () => {
    expect(resolveStartMatchWinner(p1, p2, { p1: 10, p2: 5 }, { p1: 2, p2: 0 })).toBe('p1');
    expect(resolveStartMatchWinner(p1, p2, { p1: 5, p2: 5 }, { p1: 1, p2: 2 })).toBe('p1');
    expect(resolveStartMatchWinner(p1, p2, { p1: 5, p2: 5 }, { p1: 2, p2: 1 })).toBe('p2');
  });

  it('完全な同点はdraw', () => {
    expect(resolveStartMatchWinner(p1, p2, { p1: 5, p2: 5 }, { p1: 1, p2: 1 })).toBe('draw');
  });
});

// フロントエンドと共有する共通フィクスチャ（issue #529）。
// resolveStartMatchWinnerは決着後にだけ呼ばれるため、未決着のシナリオは対象外
// （未決着はmatchReplay.test.jsで検証する）。
const { scenarios } = JSON.parse(
  readFileSync(new URL('../shared-fixtures/game-scenarios.json', import.meta.url), 'utf-8')
);

describe('resolveStartMatchWinnerと共通フィクスチャの一致 (issue #529)', () => {
  const decided = scenarios.filter((s) => s.expected.winner !== '');

  it.each(decided.map((s) => [s.name, s]))('%s', (_name, { expected }) => {
    expect(
      resolveStartMatchWinner({ playerId: 'p1' }, { playerId: 'p2' }, expected.scores, expected.shocks)
    ).toBe(expected.winner);
  });
});

describe('repositoryの純粋関数', () => {
  it('computeEloDiffは同レート勝ちで+16、負けで-16、分けで0', () => {
    expect(computeEloDiff(1500, 1500, 1)).toBe(16);
    expect(computeEloDiff(1500, 1500, 0)).toBe(-16);
    expect(computeEloDiff(1500, 1500, 0.5)).toBe(0);
  });

  it('疑似プレイヤー判定と生成', () => {
    expect(isHumanPseudoPlayerId('human')).toBe(true);
    expect(isHumanPseudoPlayerId('p2')).toBe(true);
    expect(isHumanPseudoPlayerId('ai-1')).toBe(false);
    expect(makeHumanPseudoPlayer('p1')).toMatchObject({ playerId: 'p1', rating: 1500 });
  });
});

const { runStartMatchSimulation } = requireFromHere('./matchSimulation.js');

describe('runStartMatchSimulation (issue #528)', () => {
  it('自己対戦を最後まで進め、勝者とログを返す', () => {
    const p1 = { playerId: 'ai-random', name: 'ランダム' };
    const p2 = { playerId: 'ai-random', name: 'ランダム2' };
    const { scores, shocks, logs, winnerId } = runStartMatchSimulation(p1, p2);
    expect(logs.length).toBeGreaterThan(0);
    expect(['ai-random', 'draw']).toContain(winnerId);
    expect(scores.p1).toBeGreaterThanOrEqual(0);
    expect(scores.p2).toBeGreaterThanOrEqual(0);
    expect(shocks.p1).toBeLessThanOrEqual(3);
    expect(shocks.p2).toBeLessThanOrEqual(3);
    // 各ターンのログは残り椅子を1脚ずつ減らす
    expect(logs[logs.length - 1].remainingChairs).toHaveLength(12 - logs.length);
  });
});
