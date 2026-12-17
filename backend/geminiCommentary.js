'use strict';

const { GAME_RULES } = require('./rules.js');

// Gemini実況の入力サニタイズとREST API呼び出し（issue #528でhandler.jsから抽出）。

const COMMENTARY_TIMEOUT_MS = 5000; // Gemini APIの応答が遅い場合はモック解説にフォールバックする

// gameState/actionから想定するフィールドのみを安全な型で取り出す。
// 未検証の値をそのままプロンプトへ埋め込まない(プロンプトインジェクション対策)。
function sanitizeGameStateForCommentary(gameState) {
  if (!gameState || typeof gameState !== 'object') return {};
  const toScoreLike = (value) => ({
    p1: Number.isFinite(value?.p1) ? value.p1 : 0,
    p2: Number.isFinite(value?.p2) ? value.p2 : 0,
  });
  const remainingChairs = Array.isArray(gameState.remainingChairs)
    ? gameState.remainingChairs.filter((c) => Number.isInteger(c)).slice(0, GAME_RULES.TOTAL_CHAIRS)
    : [];
  return {
    scores: toScoreLike(gameState.scores),
    shocks: toScoreLike(gameState.shocks),
    remainingChairs,
    winner: typeof gameState.winner === 'string' ? gameState.winner.slice(0, 50) : '',
  };
}

function sanitizeActionForCommentary(action) {
  if (!action || typeof action !== 'object') return {};
  return {
    isHumanSetter: action.isHumanSetter === true,
    chosenChair: Number.isInteger(action.chosenChair) ? action.chosenChair : null,
    isShocked: action.isShocked === true,
  };
}

const GEMINI_MODEL = 'gemini-2.5-flash';

// GeminiのREST APIを直接呼ぶ（issue #546）。以前は@google/genai SDKを
// 使っていたが、npm workspacesで依存がリポジトリ直下へ巻き上げられ、
// backendのデプロイzipに含まれなかったため、本番では常にモック実況に
// なっていた。SDKを介さず標準のfetchで呼ぶことで、zipへ同梱すべき
// 依存自体を無くす。失敗時は呼び出し側でモック実況へ縮退させる。
async function requestGeminiCommentary(prompt) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), COMMENTARY_TIMEOUT_MS);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': process.env.GEMINI_API,
        },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        signal: controller.signal,
      }
    );
    if (!response.ok) {
      throw new Error(`Gemini API responded with ${response.status}`);
    }
    const data = await response.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    return parts.map((part) => part.text || '').join('');
  } finally {
    clearTimeout(timer);
  }
}


module.exports = { sanitizeGameStateForCommentary, sanitizeActionForCommentary, requestGeminiCommentary };
