'use strict';

// 公開APIの1日あたりの利用上限（issue #524）。数え方はdev-standardsの
// 共通ヘルパー（dailyRateLimit.js）に任せ、ここは上限値と識別子だけを持つ。
// 上限は環境変数で調整できる。日付の区切りはUTCである。

const { UpdateItemCommand } = require('@aws-sdk/client-dynamodb');
const { ddbClient, COMMENTARY_RATE_LIMIT_TABLE } = require('./dynamoClient.js');
const { incrementAndCheckDailyLimit, createRateLimiter } = require('./dailyRateLimit.js');
const { corsHeaders, logOpsError } = require('./http.js');

const KEY_ATTRIBUTE = 'key';

function limitFromEnv(name, fallback) {
  const configured = Number.parseInt(process.env[name], 10);
  return Number.isInteger(configured) && configured > 0 ? configured : fallback;
}

// Gemini実況はアプリ全体で数える。課金が発生するため、カウンタ更新の失敗は
// 例外のまま返し、呼び出し側でGeminiを呼ばずにモック実況へ縮退させる。
function isWithinCommentaryLimit() {
  return incrementAndCheckDailyLimit({
    ddb: ddbClient,
    UpdateItemCommand,
    tableName: COMMENTARY_RATE_LIMIT_TABLE,
    keyAttribute: KEY_ATTRIBUTE,
    identifier: 'commentary#global',
    limit: limitFromEnv('COMMENTARY_DAILY_LIMIT', 200),
  });
}

// 接続元ごとの制限は、カウンタの障害で本来の機能を止めない（fail-open）。
// 障害には気づけるよう、[OpsError]としてログへ出す。
const ipLimiter = createRateLimiter({
  ddb: ddbClient,
  UpdateItemCommand,
  keyAttribute: KEY_ATTRIBUTE,
  tableName: () => COMMENTARY_RATE_LIMIT_TABLE,
  onError: (_message, error) => logOpsError('rateLimit', error),
});

function isWithinSaveMatchLimit(event) {
  return ipLimiter.isWithinIpLimit(event, {
    name: 'save-match',
    ip: limitFromEnv('SAVE_MATCH_DAILY_LIMIT_PER_IP', 50),
  });
}

function isWithinClientErrorLimit(event) {
  return ipLimiter.isWithinIpLimit(event, {
    name: 'report-client-error',
    ip: limitFromEnv('CLIENT_ERROR_DAILY_LIMIT_PER_IP', 20),
  });
}

function tooManyRequestsResponse(event) {
  return {
    statusCode: 429,
    headers: corsHeaders(event),
    body: JSON.stringify({ error: 'Daily request limit exceeded' }),
  };
}

module.exports = {
  isWithinCommentaryLimit,
  isWithinSaveMatchLimit,
  isWithinClientErrorLimit,
  tooManyRequestsResponse,
};
