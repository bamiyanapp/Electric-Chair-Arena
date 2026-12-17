import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { replayMatchLogs } from './matchReplay.js';
import { GAME_RULES } from './rules.js';

// フロントエンドと共有する共通フィクスチャ（issue #529）。片方の定数や
// 勝敗判定だけを変更すると、このテストかフロントエンド側の対応テストが
// 失敗する。
const fixture = JSON.parse(
  readFileSync(new URL('../shared-fixtures/game-scenarios.json', import.meta.url), 'utf-8')
);

// フィクスチャのchooser形式を、save-matchのログ形式（人間=p1）へ変換する。
// scores・shocks・remainingChairsもフロントエンドが送る形で付ける。
function toLogs(turns) {
  const scores = { p1: 0, p2: 0 };
  const shocks = { p1: 0, p2: 0 };
  let remaining = Array.from({ length: fixture.rules.TOTAL_CHAIRS }, (_, i) => i + 1);
  return turns.map((turn, i) => {
    if (turn.isShocked) {
      shocks[turn.chooser] += 1;
      scores[turn.chooser] = 0;
    } else {
      scores[turn.chooser] += turn.chosenChair;
    }
    remaining = remaining.filter((chair) => chair !== turn.chosenChair);
    return {
      turn: i + 1,
      isHumanSetter: turn.chooser === 'p2',
      chosenChair: turn.chosenChair,
      isShocked: turn.isShocked,
      remainingChairs: [...remaining],
      scores: { ...scores },
      shocks: { ...shocks },
    };
  });
}

describe('matchReplay (issue #523)', () => {
  it('rule constants match the shared fixture (issue #529)', () => {
    expect(GAME_RULES.TOTAL_CHAIRS).toBe(fixture.rules.TOTAL_CHAIRS);
    expect(GAME_RULES.WINNING_SCORE).toBe(fixture.rules.WINNING_SCORE);
    expect(GAME_RULES.MAX_SHOCKS).toBe(fixture.rules.MAX_SHOCKS);
    expect(GAME_RULES.MIN_CHAIRS_TO_END).toBe(fixture.rules.MIN_CHAIRS_TO_END);
  });

  it.each(fixture.scenarios.map((s) => [s.name, s]))(
    'replays the shared scenario: %s',
    (_name, scenario) => {
      const result = replayMatchLogs(toLogs(scenario.turns));
      expect(result.valid).toBe(true);
      expect(result.scores).toEqual(scenario.expected.scores);
      expect(result.shocks).toEqual(scenario.expected.shocks);
      expect(result.winner).toBe(scenario.expected.winner);
    }
  );

  it('replays with the human on the p2 side', () => {
    const scenario = fixture.scenarios.find((s) => s.name === 'score-win-p2');
    // 人間がp2の場合、isHumanSetterは「座る側がp1」のときにtrueになる
    const logs = toLogs(scenario.turns).map((log) => ({ ...log, isHumanSetter: !log.isHumanSetter }));
    const result = replayMatchLogs(logs, 'p2');
    expect(result.valid).toBe(true);
    expect(result.winner).toBe('p2');
  });

  it('accepts logs without the optional scores/shocks/remainingChairs fields', () => {
    const scenario = fixture.scenarios.find((s) => s.name === 'score-win-p1');
    const logs = toLogs(scenario.turns).map(({ turn, isHumanSetter, chosenChair, isShocked }) => (
      { turn, isHumanSetter, chosenChair, isShocked }
    ));
    expect(replayMatchLogs(logs).valid).toBe(true);
  });

  it.each([
    ['empty logs', []],
    ['non-array logs', 'logs'],
    ['non-object log entry', [null]],
  ])('rejects %s', (_name, logs) => {
    expect(replayMatchLogs(logs).valid).toBe(false);
  });

  it('rejects a skipped turn number', () => {
    const logs = toLogs(fixture.scenarios[0].turns);
    logs[1] = { ...logs[1], turn: 3 };
    expect(replayMatchLogs(logs).valid).toBe(false);
  });

  it('rejects non-boolean isHumanSetter / isShocked', () => {
    const logs = toLogs(fixture.scenarios[0].turns);
    logs[0] = { ...logs[0], isShocked: 'false' };
    expect(replayMatchLogs(logs).valid).toBe(false);
  });

  it('rejects choosing the same chair twice', () => {
    const logs = toLogs(fixture.scenarios[0].turns);
    logs[1] = { ...logs[1], chosenChair: logs[0].chosenChair };
    expect(replayMatchLogs(logs).valid).toBe(false);
  });

  it('rejects logs that continue after the match was decided', () => {
    const logs = toLogs(fixture.scenarios[0].turns);
    logs.push({
      turn: logs.length + 1,
      isHumanSetter: true,
      chosenChair: 3,
      isShocked: false,
    });
    expect(replayMatchLogs(logs).valid).toBe(false);
  });

  it.each(['scores', 'shocks', 'remainingChairs'])(
    'rejects a tampered %s field in a log entry',
    (field) => {
      const logs = toLogs(fixture.scenarios[0].turns);
      const tampered = field === 'remainingChairs' ? [1, 2, 3] : { p1: 999, p2: 0 };
      logs[2] = { ...logs[2], [field]: tampered };
      expect(replayMatchLogs(logs).valid).toBe(false);
    }
  );
});
