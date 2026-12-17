'use strict';

// HTTPレスポンスの共通処理（issue #528でhandler.jsから抽出）。

// エラー発生時の共通レスポンスを組み立てる。内部のエラーメッセージ/スタックは
// クライアントに返さず、相関用のrequestIdとともにサーバー側ログにのみ出力する。
// DynamoDB障害を握りつぶしてフォールバックする箇所の検知用ログ（issue #522）。
// Lambdaとしては正常終了するためErrorsメトリクスでは検知できない。
// serverless.ymlのMetricFilterが'[OpsError]'を数え、Alarmから通知する。
function logOpsError(operation, error) {
  console.error('[OpsError]', JSON.stringify({ operation, message: error.message }));
}

// CORSの許可オリジン（issue #536）。本番のGitHub Pagesと、ローカル開発
// （frontendのdevサーバー）だけを許可する。環境変数ALLOWED_ORIGINS
// （カンマ区切り）で上書きできる。
const DEFAULT_ALLOWED_ORIGINS = ['https://bamiyanapp.github.io', 'http://localhost:3000'];

function allowedOrigins() {
  const configured = process.env.ALLOWED_ORIGINS;
  if (!configured) return DEFAULT_ALLOWED_ORIGINS;
  return configured.split(',').map((origin) => origin.trim()).filter(Boolean);
}

// リクエストのOriginが許可一覧にあればその値を、無ければ先頭の許可
// オリジンを返す。許可外のオリジンからはブラウザが応答の読み取りを
// 止めるため、全許可（'*'）にはしない。
function corsHeaders(event) {
  const headers = (event && event.headers) || {};
  const origin = headers.origin || headers.Origin;
  const allowed = allowedOrigins();
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0],
    Vary: 'Origin',
  };
}

function errorResponse(statusCode, clientMessage, logContext, error, event) {
  const requestId = `${logContext}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  console.error('[%s] %s failed:', requestId, logContext, error);
  return {
    statusCode,
    headers: corsHeaders(event),
    body: JSON.stringify({ error: clientMessage, requestId }),
  };
}


module.exports = { logOpsError, corsHeaders, errorResponse };
