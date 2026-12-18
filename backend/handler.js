'use strict';

const { randomUUID } = require('crypto');
const { GAME_RULES } = require('./rules.js');
const { PutCommand, GetCommand, ScanCommand, UpdateCommand, TransactWriteCommand } = require('@aws-sdk/lib-dynamodb');
const { docClient, MATCHES_TABLE, PLAYERS_TABLE, COMMENTARY_RATE_LIMIT_TABLE } = require('./dynamoClient.js');
const { initialPlayers, initialMatches } = require('./seedData.js');
const { buildClientErrorLogPayload } = require('./clientErrorReporting.js');
const { logOpsError, corsHeaders, errorResponse } = require('./http.js');
const {
  sanitizeGameStateForCommentary,
  sanitizeActionForCommentary,
  requestGeminiCommentary,
} = require('./geminiCommentary.js');
const { validateSaveMatchRequest } = require('./matchValidation.js');
const { incrementCommentaryCounter } = require('./commentaryRateLimit.js');
const { computeAiMove } = require('./aiStrategy.js');

const ELO_K_FACTOR = 32;

// レーティングを持たない疑似プレイヤーID。'human'は人間対AIモード、
// 'p1'/'p2'はローカルPVPモードの各プレイヤーを表す。
const HUMAN_PSEUDO_PLAYER_NAMES = {
  human: 'あなた (人間)',
  p1: 'プレイヤー1',
  p2: 'プレイヤー2',
};

function isHumanPseudoPlayerId(playerId) {
  return Object.prototype.hasOwnProperty.call(HUMAN_PSEUDO_PLAYER_NAMES, playerId);
}

function makeHumanPseudoPlayer(playerId) {
  return { playerId, name: HUMAN_PSEUDO_PLAYER_NAMES[playerId], rating: 1500, winCount: 0, matchCount: 0 };
}

// ELOレーティングの変動量を計算する。resultは対戦結果(1=勝ち, 0.5=分け, 0=負け)。
// 戻り値はplayerRating側の増減量(相手はこの値をマイナスした分だけ増減させる)。
function computeEloDiff(playerRating, opponentRating, result) {
  const expected = 1 / (1 + Math.pow(10, (opponentRating - playerRating) / 400));
  return Math.round(ELO_K_FACTOR * (result - expected));
}

// 試合終了後のスコアボードをDynamoDBへ記録する。matchIdはUUIDのため衝突は
// 実質起こり得ないが、万一の衝突で既存の試合記録を上書きしないよう
// attribute_not_existsで条件付き書き込みにする。書き込み失敗時(衝突含む)も
// ゲーム結果のレスポンスは返す。
async function recordMatchToDynamo(match) {
  try {
    await docClient.send(new PutCommand({
      TableName: MATCHES_TABLE,
      Item: match,
      ConditionExpression: 'attribute_not_exists(matchId)',
    }));
  } catch (error) {
    logOpsError('recordMatchToDynamo', error);
  }
}

// プレイヤーのレーティング・勝敗数をDynamoDBへ加算更新する。read-modify-write
// (読み出し→ローカルで加算→無条件PutCommandで全属性上書き)だと、同一AIに対する
// 複数の試合結果がほぼ同時に保存された場合、後勝ちで一方の更新が失われる
// (lost update)。ADD/if_not_existsによる加算式のUpdateCommandに変更し、
// DynamoDB側でアトミックに反映されるようにする。項目がまだ存在しない
// (初回保存)場合はif_not_existsのフォールバック値としてplayer(=getPlayerById等
// が返すシード初期値)の値を使う。
// プレイヤーのレーティング更新用UpdateCommandの入力を組み立てる。
// 単独のUpdateと、saveMatchのトランザクションの両方で使う。
function buildPlayerRatingUpdateInput(player, ratingDiff, isWin) {
  return {
    TableName: PLAYERS_TABLE,
    Key: { playerId: player.playerId },
    UpdateExpression:
      'SET rating = if_not_exists(rating, :seedRating) + :ratingDiff, ' +
      'matchCount = if_not_exists(matchCount, :seedMatchCount) + :one, ' +
      'winCount = if_not_exists(winCount, :seedWinCount) + :winInc, ' +
      '#name = if_not_exists(#name, :name), ' +
      '#type = if_not_exists(#type, :type), ' +
      'updatedAt = :updatedAt',
    ExpressionAttributeNames: { '#name': 'name', '#type': 'type' },
    ExpressionAttributeValues: {
      ':seedRating': player.rating,
      ':ratingDiff': ratingDiff,
      ':seedMatchCount': player.matchCount,
      ':seedWinCount': player.winCount,
      ':one': 1,
      ':winInc': isWin ? 1 : 0,
      ':name': player.name,
      ':type': player.type,
      ':updatedAt': new Date().toISOString(),
    },
  };
}

async function applyPlayerRatingUpdate(player, ratingDiff, isWin) {
  try {
    await docClient.send(new UpdateCommand(buildPlayerRatingUpdateInput(player, ratingDiff, isWin)));
  } catch (error) {
    logOpsError('applyPlayerRatingUpdate', error);
  }
}

// DynamoDBからプレイヤー一覧を取得する。未登録/取得失敗時は初期データにフォールバックする。
async function loadPlayers() {
  try {
    const result = await docClient.send(new ScanCommand({ TableName: PLAYERS_TABLE }));
    if (result.Items && result.Items.length > 0) {
      return { players: result.Items, degraded: false };
    }
  } catch (error) {
    logOpsError('loadPlayers', error);
    // initialPlayersの要素を直接返すと、呼び出し元がプレイヤーオブジェクトを
    // 直接ミューテートする(レーティング更新など)際にシードデータの共有シングルトンを
    // 汚染し、無関係な別リクエストの結果に混入してしまう。必ずコピーを返す。
    return { players: initialPlayers.map(p => ({ ...p })), degraded: true };
  }
  // テーブルが空（未登録）の場合は初期データを返すが、障害ではないため
  // degradedにはしない。
  return { players: initialPlayers.map(p => ({ ...p })), degraded: false };
}

// DynamoDBから単一プレイヤーを取得する。未登録/取得失敗時は初期データにフォールバックする。
async function getPlayerById(playerId) {
  try {
    const result = await docClient.send(new GetCommand({ TableName: PLAYERS_TABLE, Key: { playerId } }));
    if (result.Item) {
      return result.Item;
    }
  } catch (error) {
    logOpsError('getPlayerById', error);
  }
  const fallback = initialPlayers.find(p => p.playerId === playerId);
  return fallback ? { ...fallback } : null;
}

// get-matchesの応答上限と、Scanの繰り返し上限（issue #525）。
// Scanは1回あたり最大1MBまでしか返さないため、LastEvaluatedKeyが
// 無くなるまで読み続けないと試合が黙って欠落する。読み取りが際限なく
// 伸びないようページ数にも上限を設け、超えたらログへ残す。
const MAX_MATCHES_RETURNED = 50;
const MAX_MATCH_SCAN_PAGES = 10;

// DynamoDBから試合履歴一覧を取得する（作成日時の降順、最新50件まで）。
// 未登録/取得失敗時は初期データにフォールバックする。
async function loadMatches() {
  try {
    const items = [];
    let exclusiveStartKey;
    for (let page = 0; page < MAX_MATCH_SCAN_PAGES; page++) {
      const result = await docClient.send(new ScanCommand({
        TableName: MATCHES_TABLE,
        ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
      }));
      items.push(...(result.Items || []));
      exclusiveStartKey = result.LastEvaluatedKey;
      if (!exclusiveStartKey) {
        break;
      }
      if (page === MAX_MATCH_SCAN_PAGES - 1) {
        logOpsError('loadMatches', new Error(
          `Scan exceeded ${MAX_MATCH_SCAN_PAGES} pages; returning the newest ${MAX_MATCHES_RETURNED} of the scanned matches`
        ));
      }
    }
    if (items.length > 0) {
      return {
        matches: items
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          .slice(0, MAX_MATCHES_RETURNED),
        degraded: false,
      };
    }
  } catch (error) {
    logOpsError('loadMatches', error);
    return { matches: seedMatches(), degraded: true };
  }
  // テーブルが空（未登録）の場合は初期データを返すが、障害ではないため
  // degradedにはしない。
  return { matches: seedMatches(), degraded: false };
}

function seedMatches() {
  return [...initialMatches]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, MAX_MATCHES_RETURNED)
    .map(m => ({ ...m }));
}

// DynamoDBから単一の試合結果を取得する。未登録/取得失敗時は初期データにフォールバックする。
async function getMatchById(matchId) {
  try {
    const result = await docClient.send(new GetCommand({ TableName: MATCHES_TABLE, Key: { matchId } }));
    if (result.Item) {
      return result.Item;
    }
  } catch (error) {
    logOpsError('getMatchById', error);
  }
  const fallback = initialMatches.find(m => m.matchId === matchId);
  return fallback ? { ...fallback } : null;
}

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

module.exports.getAiMove = async (event) => {
  try {
    const body = event.body ? JSON.parse(event.body) : {};
    const { aiPlayerId, role, remainingChairs, selfScore, opponentScore, selfShocks, opponentShocks, opponentHistory } = body;

    if (!aiPlayerId || !role || !remainingChairs) {
      return {
        statusCode: 400,
        headers: corsHeaders(event),
        body: JSON.stringify({ error: 'Missing parameters' }),
      };
    }

    const isValidChairNumber = (c) => Number.isInteger(c) && c >= 1 && c <= GAME_RULES.TOTAL_CHAIRS;
    const isValidRemainingChairs = Array.isArray(remainingChairs) &&
      remainingChairs.length > 0 &&
      remainingChairs.every(isValidChairNumber);

    if (!isValidRemainingChairs || (role !== 'set' && role !== 'choose')) {
      return {
        statusCode: 400,
        headers: corsHeaders(event),
        body: JSON.stringify({ error: 'remainingChairs must be a non-empty array of valid chair numbers, and role must be "set" or "choose"' }),
      };
    }

    // 対局状態(スコア・感電回数)は任意項目。省略した呼び出し元に対しては
    // 従来通り状態非依存のロジックにフォールバックする(computeAiMove側の
    // デフォルト値による)ため、ここでは指定された場合のみ形式を検証する。
    const isValidOptionalNonNegativeInt = (v) => v === undefined || (Number.isInteger(v) && v >= 0);
    if (![selfScore, opponentScore, selfShocks, opponentShocks].every(isValidOptionalNonNegativeInt)) {
      return {
        statusCode: 400,
        headers: corsHeaders(event),
        body: JSON.stringify({ error: 'selfScore/opponentScore/selfShocks/opponentShocks must be non-negative integers if provided' }),
      };
    }

    if (!isValidOpponentHistory(opponentHistory, isValidChairNumber)) {
      return {
        statusCode: 400,
        headers: corsHeaders(event),
        body: JSON.stringify({ error: 'opponentHistory must contain setterActions/chooserActions arrays of { chosenChair, availableChairs } if provided' }),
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

    // ゲーム状態初期化
    let remainingChairs = Array.from({ length: GAME_RULES.TOTAL_CHAIRS }, (_, i) => i + 1);
    const scores = { p1: 0, p2: 0 };
    const shocks = { p1: 0, p2: 0 };
    const logs = [];
    let turn = 1;

    // ゲーム終了判定ヘルパー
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

    const winnerId = resolveStartMatchWinner(p1, p2, scores, shocks);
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

const COMMENTARY_MAX_BODY_LENGTH = 10 * 1024; // これを超えるリクエストボディは即座に拒否する
const COMMENTARY_CACHE_MAX_SIZE = 200;
const commentaryCache = new Map();

module.exports.generateCommentary = async (event) => {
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
};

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
