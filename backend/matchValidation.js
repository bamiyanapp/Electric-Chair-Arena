'use strict';

const { replayMatchLogs } = require('./matchReplay.js');
const { GAME_RULES } = require('./rules.js');

// save-match・ai-moveリクエストの検証（issue #528でhandler.jsから抽出）。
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


// opponentHistory.setterActions/chooserActionsの各要素
// { chosenChair: number, availableChairs: number[] } の形式を検証する
// (issue #167)。availableChairsはchosenChairを実際に選んだ時点での選択肢
// (残り椅子)であり、chosenChairを含む有効な椅子番号の配列でなければならない。
function isValidOpponentAction(action, isValidChairNumber) {
  if (!action || typeof action !== 'object') return false;
  const { chosenChair, availableChairs } = action;
  return (
    isValidChairNumber(chosenChair) &&
    Array.isArray(availableChairs) &&
    availableChairs.length > 0 &&
    availableChairs.every(isValidChairNumber) &&
    availableChairs.includes(chosenChair)
  );
}

// opponentHistory自体は任意項目。省略時はcomputeAiMove側で観測無し(0件)として
// 扱われ、従来通りの均衡プレイにフォールバックする。指定された場合のみ、
// setterActions/chooserActions(いずれも任意)の形式を検証する。1試合の
// ターン数はGAME_RULES.TOTAL_CHAIRSを超えないため、それぞれの配列長も
// 同じ上限で制限する。
function isValidOpponentHistory(opponentHistory, isValidChairNumber) {
  if (opponentHistory === undefined) return true;
  if (!opponentHistory || typeof opponentHistory !== 'object' || Array.isArray(opponentHistory)) return false;
  const { setterActions, chooserActions } = opponentHistory;
  const isValidActionList = (actions) =>
    actions === undefined || (
      Array.isArray(actions) &&
      actions.length <= GAME_RULES.TOTAL_CHAIRS &&
      actions.every((a) => isValidOpponentAction(a, isValidChairNumber))
    );
  return isValidActionList(setterActions) && isValidActionList(chooserActions);
}

// ai-moveのリクエストボディを検証し、問題があればクライアント向け
// エラーメッセージを返す。問題なければundefinedを返す（issue #528）。
// 対局状態(スコア・感電回数)は任意項目。省略した呼び出し元に対しては
// 従来通り状態非依存のロジックにフォールバックする(computeAiMove側の
// デフォルト値による)ため、指定された場合のみ形式を検証する。
function validateAiMoveRequest(body) {
  const { aiPlayerId, role, remainingChairs, selfScore, opponentScore, selfShocks, opponentShocks, opponentHistory } = body;
  if (!aiPlayerId || !role || !remainingChairs) {
    return 'Missing parameters';
  }
  const isValidChairNumber = (c) => Number.isInteger(c) && c >= 1 && c <= GAME_RULES.TOTAL_CHAIRS;
  const isValidRemainingChairs = Array.isArray(remainingChairs) &&
    remainingChairs.length > 0 &&
    remainingChairs.every(isValidChairNumber);
  if (!isValidRemainingChairs || (role !== 'set' && role !== 'choose')) {
    return 'remainingChairs must be a non-empty array of valid chair numbers, and role must be "set" or "choose"';
  }
  const isValidOptionalNonNegativeInt = (v) => v === undefined || (Number.isInteger(v) && v >= 0);
  if (![selfScore, opponentScore, selfShocks, opponentShocks].every(isValidOptionalNonNegativeInt)) {
    return 'selfScore/opponentScore/selfShocks/opponentShocks must be non-negative integers if provided';
  }
  if (!isValidOpponentHistory(opponentHistory, isValidChairNumber)) {
    return 'opponentHistory must contain setterActions/chooserActions arrays of { chosenChair, availableChairs } if provided';
  }
  return undefined;
}

module.exports = { validateSaveMatchRequest, validateAiMoveRequest };
