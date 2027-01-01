'use strict';

const { randomUUID } = require('crypto');
const { buildClientErrorLogPayload } = require('./clientErrorReporting.js');
const { corsHeaders, errorResponse } = require('./http.js');
const { validateSaveMatchRequest, validateAiMoveRequest } = require('./matchValidation.js');
const { computeAiMove } = require('./aiStrategy.js');
const {
  isHumanPseudoPlayerId,
  makeHumanPseudoPlayer,
  recordMatchToDynamo,
  loadPlayers,
  getPlayerById,
  loadMatches,
  getMatchById,
} = require('./repository.js');
const { generateCommentary } = require('./commentaryHandler.js');
const { planAiRatingUpdate, persistSavedMatch } = require('./matchPersistence.js');
const {
  isWithinSaveMatchLimit,
  isWithinClientErrorLimit,
  tooManyRequestsResponse,
} = require('./rateLimit.js');
const {
  runStartMatchSimulation,
  applyStartMatchRatingUpdates,
} = require('./matchSimulation.js');

module.exports.getPlayers = async (event) => {
  const { players, degraded } = await loadPlayers();
  return {
    statusCode: 200,
    headers: {
      ...corsHeaders(event),
    },
    body: JSON.stringify({
      players,
      // DynamoDB障害で初期データへフォールバックしている間だけ付ける（issue #522）
      ...(degraded ? { degraded: true } : {}),
    }),
  };
};

module.exports.getLeaderboard = async (event) => {
  const { players, degraded } = await loadPlayers();
  const sortedPlayers = [...players].sort((a, b) => b.rating - a.rating);
  return {
    statusCode: 200,
    headers: {
      ...corsHeaders(event),
    },
    body: JSON.stringify({
      leaderboard: sortedPlayers,
      ...(degraded ? { degraded: true } : {}),
    }),
  };
};

module.exports.getAiMove = async (event) => {
  try {
    const body = event.body ? JSON.parse(event.body) : {};
    const { aiPlayerId, role, remainingChairs, selfScore, opponentScore, selfShocks, opponentShocks, opponentHistory } = body;

    const validationError = validateAiMoveRequest(body);
    if (validationError) {
      return {
        statusCode: 400,
        headers: corsHeaders(event),
        body: JSON.stringify({ error: validationError }),
      };
    }

    const move = computeAiMove(aiPlayerId, role, remainingChairs, { selfScore, opponentScore, selfShocks, opponentShocks, opponentHistory });

    return {
      statusCode: 200,
      headers: corsHeaders(event),
      body: JSON.stringify(move),
    };
  } catch (error) {
    return errorResponse(500, 'Failed to compute AI move', 'getAiMove', error, event);
  }
};

module.exports.getMatches = async (event) => {
  const { matches, degraded } = await loadMatches();
  return {
    statusCode: 200,
    headers: {
      ...corsHeaders(event),
    },
    body: JSON.stringify({
      matches,
      ...(degraded ? { degraded: true } : {}),
    }),
  };
};

module.exports.getMatchResult = async (event) => {
  const params = event.queryStringParameters || {};
  const { matchId } = params;

  if (!matchId) {
    return {
      statusCode: 400,
      headers: {
        ...corsHeaders(event),
      },
      body: JSON.stringify({ error: 'matchId is required' }),
    };
  }

  const match = await getMatchById(matchId);

  if (!match) {
    return {
      statusCode: 404,
      headers: {
        ...corsHeaders(event),
      },
      body: JSON.stringify({ error: 'Match not found' }),
    };
  }

  return {
    statusCode: 200,
    headers: {
      ...corsHeaders(event),
    },
    body: JSON.stringify({
      match,
    }),
  };
};
module.exports.computeAiMove = computeAiMove;

module.exports.startMatch = async (event) => {
  try {
    const body = event.body ? JSON.parse(event.body) : {};
    const { player1Id, player2Id } = body;

    if (!player1Id || !player2Id) {
      return {
        statusCode: 400,
        headers: {
          ...corsHeaders(event),
        },
        body: JSON.stringify({ error: 'player1Id and player2Id are required' }),
      };
    }

    const [p1, p2] = await Promise.all([getPlayerById(player1Id), getPlayerById(player2Id)]);

    if (!p1 || !p2) {
      return {
        statusCode: 404,
        headers: {
          ...corsHeaders(event),
        },
        body: JSON.stringify({ error: 'One or both players not found' }),
      };
    }

    const { scores, shocks, logs, winnerId } = runStartMatchSimulation(p1, p2);
    const { winner, ratingDiff } = await applyStartMatchRatingUpdates(winnerId, p1, p2);

    const matchId = `match-${randomUUID()}`;
    const newMatch = {
      matchId,
      player1Id,
      player2Id,
      winnerId,
      ratingDiff,
      logs,
      createdAt: new Date().toISOString(),
    };

    await recordMatchToDynamo(newMatch);

    return {
      statusCode: 200,
      headers: {
        ...corsHeaders(event),
      },
      body: JSON.stringify({
        matchId,
        player1: p1,
        player2: p2,
        winner: winnerId === 'draw' ? 'draw' : winner.name,
        ratingDiff: Math.abs(ratingDiff),
        scores,
        shocks,
        logs,
      }),
    };
  } catch (error) {
    return errorResponse(500, 'Failed to start match', 'startMatch', error, event);
  }
};

module.exports.generateCommentary = generateCommentary;

module.exports.saveMatch = async (event) => {
  try {
    const body = event.body ? JSON.parse(event.body) : {};
    const { matchId, player1Id, player2Id, winnerId, scores, shocks, logs, mode } = body;

    const validationError = validateSaveMatchRequest(body, isHumanPseudoPlayerId);
    if (validationError) {
      return {
        statusCode: 400,
        headers: {
          ...corsHeaders(event),
        },
        body: JSON.stringify({ error: validationError }),
      };
    }

    // 接続元ごとの日次上限（issue #524）。プレイヤーや試合の読み書きより前に数える
    if (!(await isWithinSaveMatchLimit(event))) {
      return tooManyRequestsResponse(event);
    }

    const [p1, p2] = await Promise.all([
      isHumanPseudoPlayerId(player1Id) ? makeHumanPseudoPlayer(player1Id) : getPlayerById(player1Id),
      isHumanPseudoPlayerId(player2Id) ? makeHumanPseudoPlayer(player2Id) : getPlayerById(player2Id),
    ]);

    if (!p1 || !p2) {
      return {
        statusCode: 404,
        headers: {
          ...corsHeaders(event),
        },
        body: JSON.stringify({ error: 'One or both players not found' }),
      };
    }

    const update = planAiRatingUpdate(player1Id, player2Id, winnerId, p1, p2);
    const ratingDiff = update ? update.ratingDiff : 0;
    const aiRatingDiff = update ? update.ratingDiff : null;

    const newMatch = {
      matchId,
      player1Id,
      player2Id,
      winnerId,
      ratingDiff: Math.abs(ratingDiff),
      aiRatingDiff,
      scores,
      shocks,
      logs,
      mode,
      createdAt: new Date().toISOString(),
    };

    const isNew = await persistSavedMatch(newMatch, update);
    if (!isNew) {
      // 再送された同一matchId。レーティングは変更せず、保存済みの結果を返す。
      const existing = await getMatchById(matchId);
      return {
        statusCode: 200,
        headers: corsHeaders(event),
        body: JSON.stringify({ success: true, match: existing || newMatch, duplicate: true }),
      };
    }

    return {
      statusCode: 200,
      headers: {
        ...corsHeaders(event),
      },
      body: JSON.stringify({ success: true, match: newMatch }),
    };
  } catch (error) {
    return errorResponse(500, 'Failed to save match', 'saveMatch', error, event);
  }
};

// フロントエンドのErrorBoundary（frontend/src/components/ErrorBoundary.tsx）が
// 捕捉した未処理例外を受け取り、CloudWatch Logsへ記録する（dev-standards/docs/
// client-error-reporting-pattern.md）。認証の無い公開エンドポイントのため、内容の
// 真偽は検証できない前提。buildClientErrorLogPayloadが長さ上限超過の切り詰め・
// 必須項目(message)の検証を行う
module.exports.reportClientError = async (event) => {
  try {
    const body = event.body ? JSON.parse(event.body) : {};
    const payload = buildClientErrorLogPayload(body);
    if (!payload) {
      return {
        statusCode: 400,
        headers: corsHeaders(event),
        body: JSON.stringify({ error: 'Missing parameters' }),
      };
    }

    // ログの容量を抑える接続元ごとの日次上限（issue #524）
    if (!(await isWithinClientErrorLimit(event))) {
      return tooManyRequestsResponse(event);
    }

    // Lambdaの標準動作でCloudWatch Logsに残る
    console.error('[ClientError]', payload);

    return {
      statusCode: 200,
      headers: corsHeaders(event),
      body: JSON.stringify({ message: 'Error reported successfully' }),
    };
  } catch (error) {
    return errorResponse(500, 'Failed to report client error', 'reportClientError', error, event);
  }
};
