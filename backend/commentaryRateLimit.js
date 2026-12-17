'use strict';

// Gemini実況の日次上限カウンタ（issue #524）。
// dev-standards/shared/lambda/dailyRateLimit.jsと同じ方式
// （UpdateItemのADD + ConditionExpressionで、読み取り・条件判定・更新を
// 単一リクエストで行いレースコンディションを避ける）を、symlinkの
// 新規作成を避けるため本リポジトリ内に実装する。
//
// 識別子は固定値'global'とし、アプリ全体で1日あたりの上限を設ける
// （ログインが無く、利用者単位では数えられないため）。
// カウンタ用テーブルはTTL属性expiresAtを有効にしておくこと。

const DEFAULT_DAILY_LIMIT = 500;
const TTL_SECONDS = 60 * 60 * 25;

function dailyLimit() {
  const configured = Number.parseInt(process.env.COMMENTARY_DAILY_LIMIT, 10);
  return Number.isInteger(configured) && configured > 0 ? configured : DEFAULT_DAILY_LIMIT;
}

// 上限内であればtrue、上限に達していればfalseを返す。
// カウンタ更新自体が失敗した場合は例外を投げる（呼び出し側で、
// Geminiを呼ばずモック実況へ縮退させる安全側の扱いにする）。
async function incrementCommentaryCounter({ docClient, UpdateCommand, tableName }) {
  const today = new Date().toISOString().slice(0, 10);
  try {
    await docClient.send(new UpdateCommand({
      TableName: tableName,
      Key: { key: `commentary#global#${today}` },
      UpdateExpression: 'ADD #count :one SET expiresAt = :expiresAt',
      ConditionExpression: 'attribute_not_exists(#count) OR #count < :limit',
      ExpressionAttributeNames: { '#count': 'count' },
      ExpressionAttributeValues: {
        ':one': 1,
        ':limit': dailyLimit(),
        ':expiresAt': Math.floor(Date.now() / 1000) + TTL_SECONDS,
      },
    }));
    return true;
  } catch (error) {
    if (error && error.name === 'ConditionalCheckFailedException') {
      return false;
    }
    throw error;
  }
}

module.exports = { incrementCommentaryCounter, DEFAULT_DAILY_LIMIT };
