'use strict';

// DynamoDBアクセスとレーティング計算（issue #528でhandler.jsから抽出）。
// 疑似プレイヤー（人間）の判定も、プレイヤー取得と合わせてここに置く。

const { PutCommand, GetCommand, ScanCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const { docClient, MATCHES_TABLE, PLAYERS_TABLE } = require('./dynamoClient.js');
const { initialPlayers, initialMatches } = require('./seedData.js');
const { logOpsError } = require('./http.js');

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

module.exports = {
  isHumanPseudoPlayerId,
  makeHumanPseudoPlayer,
  computeEloDiff,
  recordMatchToDynamo,
  buildPlayerRatingUpdateInput,
  applyPlayerRatingUpdate,
  loadPlayers,
  getPlayerById,
  loadMatches,
  getMatchById,
};
