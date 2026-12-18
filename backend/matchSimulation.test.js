import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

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
