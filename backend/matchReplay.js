'use strict';

const { GAME_RULES } = require('./rules.js');

// 勝敗判定。handler.jsのresolveStartMatchWinner・フロントエンドの
// resolveWinnerと同じ規則を使う（issue #523・#529）。
// 戻り値は'p1'・'p2'・'draw'・''（未決着）のいずれかである。
function resolveReplayWinner(scores, shocks, remainingChairsCount) {
  if (shocks.p1 >= GAME_RULES.MAX_SHOCKS || scores.p2 >= GAME_RULES.WINNING_SCORE) {
    return 'p2';
  }
  if (shocks.p2 >= GAME_RULES.MAX_SHOCKS || scores.p1 >= GAME_RULES.WINNING_SCORE) {
    return 'p1';
  }
  if (remainingChairsCount <= GAME_RULES.MIN_CHAIRS_TO_END) {
    if (scores.p1 !== scores.p2) {
      return scores.p1 > scores.p2 ? 'p1' : 'p2';
    }
    if (shocks.p1 !== shocks.p2) {
      return shocks.p1 < shocks.p2 ? 'p1' : 'p2';
    }
    return 'draw';
  }
  return '';
}

function isSamePair(actual, expected) {
  return actual && typeof actual === 'object' &&
    actual.p1 === expected.p1 && actual.p2 === expected.p2;
}

function isSameChairs(actual, expected) {
  return Array.isArray(actual) && actual.length === expected.length &&
    actual.every((chair, i) => chair === expected[i]);
}

// save-matchで申告されたターンログを再生し、勝敗・スコアと整合するかを
// 検証する（issue #523）。humanSideは人間の疑似プレイヤーがどちら側か
// （'p1'または'p2'）を表す。ログのisHumanSetterがtrueのターンは人間が
// 仕掛ける側であり、座る側はその反対になる。
//
// 限界: ログ自体を整合する形で捏造されれば通過する。isShockedの真偽
// （仕掛けた椅子）はサーバーが記憶していないため検証できない。本関数は
// 「不整合な申告の排除」までを担う。
function chooserSide(log, humanSide) {
  if (!log.isHumanSetter) return humanSide;
  return humanSide === 'p1' ? 'p2' : 'p1';
}

// ログ1件の形式と、適用後の申告値（scores・shocks・remainingChairs）の
// 整合を検証する。問題があれば理由を、無ければundefinedを返す。
function validateLogEntry(log, index, state) {
  if (!log || typeof log !== 'object') {
    return `logs[${index}] must be an object`;
  }
  if (log.turn !== index + 1) {
    return `logs[${index}].turn must be ${index + 1}`;
  }
  if (typeof log.isHumanSetter !== 'boolean' || typeof log.isShocked !== 'boolean') {
    return `logs[${index}] must have boolean isHumanSetter and isShocked`;
  }
  if (resolveReplayWinner(state.scores, state.shocks, state.remaining.length) !== '') {
    return 'logs continue after the match was decided';
  }
  if (!state.remaining.includes(log.chosenChair)) {
    return `logs[${index}].chosenChair is not an available chair`;
  }
  return undefined;
}

function validateDeclaredState(log, index, state) {
  if (log.scores !== undefined && !isSamePair(log.scores, state.scores)) {
    return `logs[${index}].scores does not match the replayed scores`;
  }
  if (log.shocks !== undefined && !isSamePair(log.shocks, state.shocks)) {
    return `logs[${index}].shocks does not match the replayed shocks`;
  }
  if (log.remainingChairs !== undefined && !isSameChairs(log.remainingChairs, state.remaining)) {
    return `logs[${index}].remainingChairs does not match the replayed chairs`;
  }
  return undefined;
}

function replayMatchLogs(logs, humanSide = 'p1') {
  const state = {
    scores: { p1: 0, p2: 0 },
    shocks: { p1: 0, p2: 0 },
    remaining: Array.from({ length: GAME_RULES.TOTAL_CHAIRS }, (_, i) => i + 1),
  };
  const fail = (reason) => ({ valid: false, reason, scores: state.scores, shocks: state.shocks, winner: '' });

  if (!Array.isArray(logs) || logs.length === 0) {
    return fail('logs must be a non-empty array');
  }

  for (let i = 0; i < logs.length; i += 1) {
    const log = logs[i];
    const entryError = validateLogEntry(log, i, state);
    if (entryError) return fail(entryError);

    const chooser = chooserSide(log, humanSide);
    if (log.isShocked) {
      state.shocks[chooser] += 1;
      state.scores[chooser] = 0;
    } else {
      state.scores[chooser] += log.chosenChair;
    }
    state.remaining = state.remaining.filter((chair) => chair !== log.chosenChair);

    const declaredError = validateDeclaredState(log, i, state);
    if (declaredError) return fail(declaredError);
  }

  return {
    valid: true,
    scores: state.scores,
    shocks: state.shocks,
    winner: resolveReplayWinner(state.scores, state.shocks, state.remaining.length),
  };
}

module.exports = { replayMatchLogs, resolveReplayWinner };
