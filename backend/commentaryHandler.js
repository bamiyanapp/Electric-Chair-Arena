'use strict';

// Gemini実況生成ハンドラ（issue #528でhandler.jsから抽出）。
// キャッシュ・日次上限・モック縮退の振る舞いは抽出前と変えていない。

const { UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const { docClient, COMMENTARY_RATE_LIMIT_TABLE } = require('./dynamoClient.js');
const { corsHeaders, errorResponse } = require('./http.js');
const {
  sanitizeGameStateForCommentary,
  sanitizeActionForCommentary,
  requestGeminiCommentary,
} = require('./geminiCommentary.js');
const { incrementCommentaryCounter } = require('./commentaryRateLimit.js');

const COMMENTARY_MAX_BODY_LENGTH = 10 * 1024; // これを超えるリクエストボディは即座に拒否する
const COMMENTARY_CACHE_MAX_SIZE = 200;
const commentaryCache = new Map();

async function generateCommentary(event) {
  try {
    if (event.body && event.body.length > COMMENTARY_MAX_BODY_LENGTH) {
      return {
        statusCode: 413,
        headers: corsHeaders(event),
        body: JSON.stringify({ error: 'Request body too large' }),
      };
    }

    const body = event.body ? JSON.parse(event.body) : {};
    const gameState = sanitizeGameStateForCommentary(body.gameState);
    const action = sanitizeActionForCommentary(body.action);

    const generateMockCommentary = () => {
      if (action.isShocked) {
        return '「おおっと！ここで痛恨のビリビリだあああ！」';
      } else if (action.chosenChair) {
        return `「${action.chosenChair}番の椅子で勝負に出た！見事セーフ！」`;
      }
      return '「熱い戦いが続いています！」';
    };

    if (!process.env.GEMINI_API) {
      console.warn('GEMINI_API is not configured, returning mock commentary.');
      return {
        statusCode: 200,
        headers: corsHeaders(event),
        body: JSON.stringify({ commentary: generateMockCommentary() })
      };
    }

    const cacheKey = JSON.stringify({ gameState, action });
    const cached = commentaryCache.get(cacheKey);
    if (cached) {
      // LRU相当: 再利用したエントリを最新として挿入し直す
      commentaryCache.delete(cacheKey);
      commentaryCache.set(cacheKey, cached);
      return {
        statusCode: 200,
        headers: corsHeaders(event),
        body: JSON.stringify({ commentary: cached }),
      };
    }

    const prompt = `あなたは「ビリビリ椅子取りゲーム」の実況解説者です。
現在のゲームの状況: ${JSON.stringify(gameState)}
直前のアクション: ${JSON.stringify(action)}
この状況を踏まえて、熱く短く（1〜2文程度で）実況解説をしてください。`;

    try {
      // Gemini課金の日次上限（issue #524）。キャッシュヒットは数えず、
      // 実際にGeminiを呼ぶ場合だけカウンタを進める。上限到達時と
      // カウンタ更新の失敗時は、Geminiを呼ばずモック実況へ縮退させる。
      const withinDailyLimit = await incrementCommentaryCounter({
        docClient,
        UpdateCommand,
        tableName: COMMENTARY_RATE_LIMIT_TABLE,
      });
      if (!withinDailyLimit) {
        console.warn('Gemini commentary daily limit reached, returning mock commentary.');
        return {
          statusCode: 200,
          headers: corsHeaders(event),
          body: JSON.stringify({ commentary: generateMockCommentary() }),
        };
      }
      const text = await requestGeminiCommentary(prompt);
      const commentary = text || generateMockCommentary();

      if (text) {
        if (commentaryCache.size >= COMMENTARY_CACHE_MAX_SIZE) {
          commentaryCache.delete(commentaryCache.keys().next().value);
        }
        commentaryCache.set(cacheKey, commentary);
      }

      return {
        statusCode: 200,
        headers: {
          ...corsHeaders(event),
        },
        body: JSON.stringify({ commentary }),
      };
    } catch (apiError) {
      console.error('Gemini API Error:', apiError);
      return {
        statusCode: 200,
        headers: {
          ...corsHeaders(event),
        },
        body: JSON.stringify({ commentary: generateMockCommentary() }),
      };
    }
  } catch (error) {
    return errorResponse(500, 'Failed to generate commentary', 'generateCommentary', error, event);
  }
}

module.exports = { generateCommentary };
