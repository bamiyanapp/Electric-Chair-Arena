import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'module';

// 他のテスト・handler.jsはaiStrategy.jsをCommonJSとして読み込む。ここだけESMの
// importで読むと、同じファイルが2つの形で計測され、--no-isolateの全体実行で
// カバレッジの合算がずれて閾値を割る。読み込み方をそろえる。
const requireFromHere = createRequire(import.meta.url);
const { computeAiMove, weightedRandomChoice } = requireFromHere('./aiStrategy.js');
const { GAME_RULES, getNumToSet } = requireFromHere('./rules.js');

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

// 乱数を固定しないと、通る分岐が実行ごとに変わり、カバレッジがCIの閾値を
// 上下する（#532のPRのCIで発生）。乱数で分かれる分岐と、対局状態で分かれる
// 分岐を、決まった入力で1つずつ検証する。
describe('aiStrategyの分岐（乱数を固定）', () => {
  const numToSet = getNumToSet(chairs.length);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ai-okanoのsetは、乱数が0.4を超えると9以上の椅子だけに仕掛ける', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const move = computeAiMove('ai-okano', 'set', chairs);
    expect(move.setChairs).toHaveLength(numToSet);
    expect(move.setChairs.every((c) => c >= 9)).toBe(true);
    expect(move.reasoning).toContain('勝負どころ');
  });

  it('ai-okanoのsetは、乱数が0.4以下だと残り椅子全体から仕掛ける', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const move = computeAiMove('ai-okano', 'set', chairs);
    expect(move.setChairs).toHaveLength(numToSet);
    expect(move.reasoning).toContain('ギャンブラーの直感');
  });

  it('ai-okanoのchooseは、低い乱数では重みを無視して選ぶ', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const move = computeAiMove('ai-okano', 'choose', chairs);
    expect(move.chosenChair).toBe(1);
    expect(move.reasoning).toContain('セオリー無視');
  });

  it('ai-okanoのchooseは、それ以外では得点の重みで選ぶ', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const move = computeAiMove('ai-okano', 'choose', chairs);
    expect(move.chosenChair).toBe(12);
    expect(move.reasoning).toContain('一気に40点');
  });

  it('ai-koyabuのsetは、4〜8の椅子が無いとき残り椅子から仕掛ける', () => {
    const remaining = [1, 2, 12];
    const move = computeAiMove('ai-koyabu', 'set', remaining);
    expect(move.setChairs).toHaveLength(getNumToSet(remaining.length));
    for (const c of move.setChairs) expect(remaining).toContain(c);
    expect(move.reasoning).toContain('残った選択肢');
  });

  it('ai-rule-basedのsetは、相手があと1回の感電で敗北するとき仕留めを優先する', () => {
    const move = computeAiMove('ai-rule-based', 'set', chairs, {
      opponentShocks: GAME_RULES.MAX_SHOCKS - 1,
    });
    expect(move.setChairs).toHaveLength(numToSet);
    expect(new Set(move.setChairs).size).toBe(numToSet);
    expect(move.reasoning).toContain('仕留めることを優先');
  });
});
