'use strict';

// save-matchの永続化とAIレーティング更新計画（issue #528でhandler.jsから抽出）。
// 振る舞いは抽出前と変えていない。

const { PutCommand, TransactWriteCommand } = require('@aws-sdk/lib-dynamodb');
const { docClient, MATCHES_TABLE } = require('./dynamoClient.js');
const {
  isHumanPseudoPlayerId,
  computeEloDiff,
  buildPlayerRatingUpdateInput,
} = require('./repository.js');

// 人間対AI戦の場合のみ、AI側のレーティング変動を計画する(DBへは書かない)。
// PVP等、両者が人間の疑似プレイヤーの場合はnullを返す。
// ratingDiffはAI視点の符号付き変動量。
function planAiRatingUpdate(player1Id, player2Id, winnerId, p1, p2) {
  const isPlayer1Human = isHumanPseudoPlayerId(player1Id);
  const isPlayer2Human = isHumanPseudoPlayerId(player2Id);
  if (isPlayer1Human === isPlayer2Human) {
    return null;
  }

  const aiPlayer = isPlayer1Human ? p2 : p1;
  const isAiWinner = winnerId === aiPlayer.playerId;
  const isDraw = winnerId === 'draw';
  const humanRating = 1500;

  let actualAi;
  if (isAiWinner) {
    actualAi = 1;
  } else if (isDraw) {
    actualAi = 0.5;
  } else {
    actualAi = 0;
  }
  // 同一AIへの別試合が同時に保存された場合、差分はわずかに古いレーティングから
  // 計算される。ELOの性質上この誤差は許容する(加算自体はDB側でアトミック)。
  const ratingDiff = computeEloDiff(aiPlayer.rating, humanRating, actualAi);
  return { aiPlayer, isAiWinner, ratingDiff };
}

function isDuplicateMatchError(error) {
  if (error && error.name === 'ConditionalCheckFailedException') return true;
  return Boolean(
    error && error.name === 'TransactionCanceledException' &&
    Array.isArray(error.CancellationReasons) &&
    error.CancellationReasons.some((r) => r && r.Code === 'ConditionalCheckFailed')
  );
}

// 試合の記録とAIレーティング更新を、常に両方成功するか両方失敗するかにする(#520)。
// 同じmatchIdの再送ではレーティングを再加算しない。重複ならfalseを返す。
async function persistSavedMatch(newMatch, update) {
  const putItem = {
    TableName: MATCHES_TABLE,
    Item: newMatch,
    ConditionExpression: 'attribute_not_exists(matchId)',
  };
  try {
    if (update) {
      await docClient.send(new TransactWriteCommand({
        TransactItems: [
          { Put: putItem },
          { Update: buildPlayerRatingUpdateInput(update.aiPlayer, update.ratingDiff, update.isAiWinner) },
        ],
      }));
    } else {
      await docClient.send(new PutCommand(putItem));
    }
    return true;
  } catch (error) {
    if (isDuplicateMatchError(error)) return false;
    throw error;
  }
}

module.exports = { planAiRatingUpdate, isDuplicateMatchError, persistSavedMatch };
