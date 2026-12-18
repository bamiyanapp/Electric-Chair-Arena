'use strict';

// AI同士の自己対戦シミュレーション（issue #528でhandler.jsから抽出）。

const { GAME_RULES } = require('./rules.js');
const { computeAiMove } = require('./aiStrategy.js');
const { computeEloDiff, applyPlayerRatingUpdate } = require('./repository.js');

// startMatchの自己対戦シミュレーションにおける1ターン分の処理。scores・shocks・
// logsは呼び出し元と共有するオブジェクト/配列をそのままミューテートし、
// フィルタ後の残り椅子(次ターンのremainingChairs)を返す。
function playStartMatchTurn(turn, p1, p2, remainingChairs, scores, shocks, logs) {
  const isP1Setter = turn % 2 !== 0;
  const setter = isP1Setter ? p1 : p2;
  const chooser = isP1Setter ? p2 : p1;

  // 親が電流を仕掛ける
  const { setChairs, reasoning: setReasoning } = computeAiMove(setter.playerId, 'set', remainingChairs);
  // 子が椅子を選択する
  const { chosenChair, reasoning: chooseReasoning } = computeAiMove(chooser.playerId, 'choose', remainingChairs);

  const isShocked = setChairs.includes(chosenChair);
  let scoreGained = 0;

  if (isShocked) {
    if (isP1Setter) {
      shocks.p2 += 1;
      scores.p2 = 0;
    } else {
      shocks.p1 += 1;
      scores.p1 = 0;
    }
  } else {
    scoreGained = chosenChair;
    if (isP1Setter) {
      scores.p2 += scoreGained;
    } else {
      scores.p1 += scoreGained;
    }
  }

  // 椅子を削除
  const nextRemainingChairs = remainingChairs.filter(c => c !== chosenChair);

  logs.push({
    turn,
    setter: setter.name,
    chooser: chooser.name,
    shockedChairs: setChairs,
    chosenChair,
    isShocked,
    scoreGained,
    scores: { ...scores },
    shocks: { ...shocks },
    remainingChairs: [...nextRemainingChairs],
    reasoning: `${setReasoning}\n${chooseReasoning}`,
  });

  return nextRemainingChairs;
}

// 最終スコア・感電数から勝者のplayerId('draw'を含む)を判定する。
function resolveStartMatchWinner(p1, p2, scores, shocks) {
  if (shocks.p1 >= GAME_RULES.MAX_SHOCKS || scores.p2 >= GAME_RULES.WINNING_SCORE) {
    return p2.playerId;
  }
  if (shocks.p2 >= GAME_RULES.MAX_SHOCKS || scores.p1 >= GAME_RULES.WINNING_SCORE) {
    return p1.playerId;
  }
  // 椅子残り1つ
  if (scores.p1 !== scores.p2) {
    return scores.p1 > scores.p2 ? p1.playerId : p2.playerId;
  }
  if (shocks.p1 !== shocks.p2) {
    return shocks.p1 < shocks.p2 ? p1.playerId : p2.playerId;
  }
  return 'draw';
}

// 勝者判定結果に応じてELOレーティングを更新し、DBへ反映する。
// 戻り値のwinnerは引き分け時はnull、ratingDiffは常にwinner側の符号付き変動量。
async function applyStartMatchRatingUpdates(winnerId, p1, p2) {
  let winner = null;
  let ratingDiff = 0;

  if (winnerId !== 'draw') {
    winner = winnerId === p1.playerId ? p1 : p2;
    const loser = winnerId === p1.playerId ? p2 : p1;

    // ELOレーティング更新
    ratingDiff = computeEloDiff(winner.rating, loser.rating, 1);

    // DBへはこの時点の(加算前の)スナップショットを渡し、アトミックな加算として
    // 反映する。ローカルの加算は下のレスポンス表示用のみに使う。
    await Promise.all([
      applyPlayerRatingUpdate(winner, ratingDiff, true),
      applyPlayerRatingUpdate(loser, -ratingDiff, false),
    ]);

    winner.rating += ratingDiff;
    loser.rating -= ratingDiff;

    winner.winCount += 1;
    winner.matchCount += 1;
    loser.matchCount += 1;

    winner.updatedAt = new Date().toISOString();
    loser.updatedAt = new Date().toISOString();
  } else {
    // 引き分け
    const p1Diff = computeEloDiff(p1.rating, p2.rating, 0.5);

    await Promise.all([
      applyPlayerRatingUpdate(p1, p1Diff, false),
      applyPlayerRatingUpdate(p2, -p1Diff, false),
    ]);

    p1.rating += p1Diff;
    p2.rating -= p1Diff;

    p1.matchCount += 1;
    p2.matchCount += 1;

    p1.updatedAt = new Date().toISOString();
    p2.updatedAt = new Date().toISOString();
  }

  return { winner, ratingDiff };
}


// AI同士の自己対戦を最後まで進め、最終状態と勝者を返す（issue #528）。
// レーティング更新・保存は呼び出し側（handler.js）の責務とする。
function runStartMatchSimulation(p1, p2) {
  let remainingChairs = Array.from({ length: GAME_RULES.TOTAL_CHAIRS }, (_, i) => i + 1);
  const scores = { p1: 0, p2: 0 };
  const shocks = { p1: 0, p2: 0 };
  const logs = [];
  let turn = 1;

  const isOver = () => {
    if (scores.p1 >= GAME_RULES.WINNING_SCORE || scores.p2 >= GAME_RULES.WINNING_SCORE) return true;
    if (shocks.p1 >= GAME_RULES.MAX_SHOCKS || shocks.p2 >= GAME_RULES.MAX_SHOCKS) return true;
    if (remainingChairs.length <= GAME_RULES.MIN_CHAIRS_TO_END) return true;
    return false;
  };

  while (!isOver()) {
    remainingChairs = playStartMatchTurn(turn, p1, p2, remainingChairs, scores, shocks, logs);
    turn++;
  }

  return { scores, shocks, logs, winnerId: resolveStartMatchWinner(p1, p2, scores, shocks) };
}

module.exports = {
  playStartMatchTurn,
  runStartMatchSimulation,
  resolveStartMatchWinner,
  applyStartMatchRatingUpdates,
};
