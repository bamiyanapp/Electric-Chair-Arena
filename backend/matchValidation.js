'use strict';

const { replayMatchLogs } = require('./matchReplay.js');
const { GAME_RULES } = require('./rules.js');

// save-matchリクエストの検証（issue #528でhandler.jsから抽出）。
// 疑似プレイヤーIDの判定は呼び出し側から注入し、このモジュールを
// handler.jsの定数から切り離す。

function validateSaveMatchRequiredFields(matchId, player1Id, player2Id, winnerId) {
  if (!matchId || !player1Id || !player2Id || !winnerId) {
    return 'Missing parameters';
  }
  return undefined;
}

function validateSaveMatchWinnerId(player1Id, player2Id, winnerId) {
  if (winnerId !== player1Id && winnerId !== player2Id && winnerId !== 'draw') {
    return 'winnerId must be player1Id, player2Id, or "draw"';
  }
  return undefined;
}

function validateSaveMatchScoreFields(scores, shocks) {
  const isNonNegativeInt = (value) => Number.isInteger(value) && value >= 0;
  const isValidScoreOrShockField = (value) =>
    value === undefined ||
    (typeof value === 'object' && value !== null &&
      isNonNegativeInt(value.p1) && isNonNegativeInt(value.p2));

  if (!isValidScoreOrShockField(scores) || !isValidScoreOrShockField(shocks)) {
    return 'scores and shocks must be objects with non-negative integer p1/p2 fields';
  }
  return undefined;
}

function validateSaveMatchMode(mode) {
  if (mode !== undefined && mode !== 'human' && mode !== 'pvp') {
    return 'mode must be "human" or "pvp"';
  }
  return undefined;
}

function validateSaveMatchLogs(logs) {
  if (logs === undefined) return undefined;
  if (!Array.isArray(logs)) {
    return 'logs must be an array';
  }

  const seenChairs = new Set();
  for (const log of logs) {
    const chosenChair = log && log.chosenChair;
    if (chosenChair === undefined) continue;

    const isValidChair = Number.isInteger(chosenChair) && chosenChair >= 1 && chosenChair <= GAME_RULES.TOTAL_CHAIRS;
    if (!isValidChair || seenChairs.has(chosenChair)) {
      return 'logs contain an invalid or duplicate chosenChair';
    }
    seenChairs.add(chosenChair);
  }
  return undefined;
}

// レーティング変動が起きる試合（人間の疑似プレイヤーとAIの組み合わせ）では、
// 申告された勝者・スコアがターンログの再生結果と一致することを検証する
// （issue #523）。PvP（両者が疑似プレイヤー）とAI同士は対象外とする。
function validateSaveMatchReplay(body, isHumanPseudoPlayerId) {
  const { player1Id, player2Id, winnerId, scores, shocks, logs } = body;
  const isPlayer1Human = isHumanPseudoPlayerId(player1Id);
  const isPlayer2Human = isHumanPseudoPlayerId(player2Id);
  if (isPlayer1Human === isPlayer2Human) {
    return undefined;
  }
  if (!Array.isArray(logs) || logs.length === 0) {
    return 'logs are required for a rated match';
  }
  const replay = replayMatchLogs(logs, isPlayer1Human ? 'p1' : 'p2');
  if (!replay.valid) {
    return `logs do not match the declared match result: ${replay.reason}`;
  }
  if (replay.winner === '') {
    return 'logs do not reach a decided match result';
  }
  const winnerBySide = { p1: player1Id, p2: player2Id, draw: 'draw' };
  if (winnerId !== winnerBySide[replay.winner]) {
    return 'winnerId does not match the replayed match result';
  }
  return validateDeclaredScores(scores, shocks, replay);
}

function validateDeclaredScores(scores, shocks, replay) {
  if (scores !== undefined && (scores.p1 !== replay.scores.p1 || scores.p2 !== replay.scores.p2)) {
    return 'scores do not match the replayed match result';
  }
  if (shocks !== undefined && (shocks.p1 !== replay.shocks.p1 || shocks.p2 !== replay.shocks.p2)) {
    return 'shocks do not match the replayed match result';
  }
  return undefined;
}

// saveMatchのリクエストボディを検証し、問題があればクライアント向け
// エラーメッセージを返す。問題なければundefinedを返す。
function validateSaveMatchRequest(body, isHumanPseudoPlayerId) {
  const { matchId, player1Id, player2Id, winnerId, scores, shocks, logs, mode } = body;
  return (
    validateSaveMatchRequiredFields(matchId, player1Id, player2Id, winnerId) ||
    validateSaveMatchWinnerId(player1Id, player2Id, winnerId) ||
    validateSaveMatchScoreFields(scores, shocks) ||
    validateSaveMatchMode(mode) ||
    validateSaveMatchLogs(logs) ||
    validateSaveMatchReplay(body, isHumanPseudoPlayerId)
  );
}

module.exports = { validateSaveMatchRequest };
