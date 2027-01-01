import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'module';
import Module from 'module';
import { GAME_RULES } from './rules.js';
import { readFileSync } from 'fs';

// handler.js内部のrequire('./dynamoClient.js')はCJSのrequireで読み込まれるため、
// commentary.test.jsと同様にvi.mockではインターセプトできない。
// そのため、handler.jsを読み込む前にNodeのrequireキャッシュへ直接モックを差し込む。
const requireFromHere = createRequire(import.meta.url);
const dynamoClientPath = requireFromHere.resolve('./dynamoClient.js');
const handlerPath = requireFromHere.resolve('./handler.js');

// PutCommand/GetCommand/ScanCommandを実際のDynamoDBのように状態を持ってエミュレートする
// (書き込み直後に読み出しても反映されるようにするため。テーブルはmatchId/playerIdをキーとするMapで表現する)。
const dynamoTables = {
  'test-matches-table': new Map(),
  'test-players-table': new Map(),
};
const tableKeyName = {
  'test-matches-table': 'matchId',
  'test-players-table': 'playerId',
};

function handleMockPutCommand(tableName, store, command) {
  const keyName = tableKeyName[tableName];
  const key = command.input.Item[keyName];
  if (command.input.ConditionExpression === `attribute_not_exists(${keyName})` && store.has(key)) {
    throw Object.assign(new Error('ConditionalCheckFailedException'), { name: 'ConditionalCheckFailedException' });
  }
  store.set(key, command.input.Item);
  return {};
}

function handleMockGetCommand(store, command) {
  const key = Object.values(command.input.Key)[0];
  const item = store.get(key);
  return item ? { Item: item } : {};
}

function handleMockScanCommand(store) {
  return { Items: Array.from(store.values()) };
}

// handler.jsのapplyPlayerRatingUpdateが生成する
// "SET x = if_not_exists(x, :seed) + :diff, ..." パターンのみをエミュレートする。
function handleMockUpdateCommand(tableName, store, command) {
  const keyName = tableKeyName[tableName];
  const key = command.input.Key[keyName];
  const existing = store.get(key) || {};
  const values = command.input.ExpressionAttributeValues || {};
  const merged = {
    ...existing,
    [keyName]: key,
    rating: (existing.rating !== undefined ? existing.rating : values[':seedRating']) + values[':ratingDiff'],
    matchCount: (existing.matchCount !== undefined ? existing.matchCount : values[':seedMatchCount']) + values[':one'],
    winCount: (existing.winCount !== undefined ? existing.winCount : values[':seedWinCount']) + values[':winInc'],
    name: existing.name !== undefined ? existing.name : values[':name'],
    type: existing.type !== undefined ? existing.type : values[':type'],
    updatedAt: values[':updatedAt'],
  };
  store.set(key, merged);
  return {};
}

// TransactWriteCommandをエミュレートする。いずれかのPutの条件が満たされなければ
// TransactionCanceledExceptionを投げ、何も適用しない(全か無か)。
function handleMockTransactWriteCommand(command) {
  const items = command.input.TransactItems;
  for (const item of items) {
    if (!item.Put) continue;
    const keyName = tableKeyName[item.Put.TableName];
    const store = dynamoTables[item.Put.TableName];
    if (item.Put.ConditionExpression === `attribute_not_exists(${keyName})` && store.has(item.Put.Item[keyName])) {
      throw Object.assign(new Error('TransactionCanceledException'), {
        name: 'TransactionCanceledException',
        CancellationReasons: [{ Code: 'ConditionalCheckFailed' }],
      });
    }
  }
  for (const item of items) {
    if (item.Put) {
      handleMockPutCommand(item.Put.TableName, dynamoTables[item.Put.TableName], { input: item.Put });
    } else if (item.Update) {
      handleMockUpdateCommand(item.Update.TableName, dynamoTables[item.Update.TableName], { input: item.Update });
    }
  }
  return {};
}

function defaultDynamoSend(command) {
  if (command.constructor.name === 'TransactWriteCommand') {
    return handleMockTransactWriteCommand(command);
  }
  const tableName = command.input.TableName;
  const store = dynamoTables[tableName];
  if (!store) return {};

  switch (command.constructor.name) {
    case 'PutCommand':
      return handleMockPutCommand(tableName, store, command);
    case 'GetCommand':
      return handleMockGetCommand(store, command);
    case 'ScanCommand':
      return handleMockScanCommand(store);
    case 'UpdateCommand':
      return handleMockUpdateCommand(tableName, store, command);
    default:
      return {};
  }
}

const dynamoSendMock = vi.fn((command) => Promise.resolve(defaultDynamoSend(command)));

const fakeDynamoClientModule = new Module(dynamoClientPath);
fakeDynamoClientModule.exports = {
  docClient: { send: dynamoSendMock },
  // 日次上限のカウンタは、常に上限内として扱う（issue #524）
  ddbClient: { send: vi.fn(async () => ({})) },
  COMMENTARY_RATE_LIMIT_TABLE: 'test-rate-limit-table',
  MATCHES_TABLE: 'test-matches-table',
  PLAYERS_TABLE: 'test-players-table',
};
Module._cache[dynamoClientPath] = fakeDynamoClientModule;

// CIのbackend-testはカバレッジ計測の都合上`--no-isolate`付きで実行され、
// テストファイル間でNodeのrequireキャッシュ(モジュールレジストリ)が共有される。
// benchmark.test.jsが(上記のモック差し込みより前に)先に./handler.jsを
// requireしていた場合、handler.js自体が実dynamoClient.jsへ紐付いた状態で
// キャッシュされてしまう。そのためhandler.jsのキャッシュエントリを明示的に
// 削除したうえで、モック差し込み後の内容で必ず再評価(再require)されるように
// する。ただし`await import(...)`(ESM動的import)はCJSモジュールに対して
// Node独自の別キャッシュ(Module._cacheの削除では無効化されない)を持つため、
// ここでは意図的にrequireFromHere(CJSのrequire)を使う。
delete Module._cache[handlerPath];
// repository.js・matchSimulation.jsもdynamoClient.jsをrequireするため、
// 本物のdynamoClient.js付きでキャッシュされていた場合は合わせて消す（issue #528）
for (const name of ['./repository.js', './matchSimulation.js', './commentaryHandler.js', './matchPersistence.js', './rateLimit.js']) {
  delete Module._cache[requireFromHere.resolve(name)];
}

const { getPlayers, startMatch, getMatchResult, getLeaderboard, getMatches, saveMatch, generateCommentary, getAiMove, reportClientError } = requireFromHere('./handler.js');

// レーティング変動が起きる試合は、ターンログの再生結果と申告が一致しないと
// 400になる（issue #523）。共通フィクスチャのシナリオから、フロントエンドが
// 送る形のログを組み立てる。
const gameScenarios = JSON.parse(
  readFileSync(new URL('../shared-fixtures/game-scenarios.json', import.meta.url), 'utf-8')
).scenarios;
function scenarioLogs(name, humanSide = 'p1') {
  const scenario = gameScenarios.find((entry) => entry.name === name);
  const scores = { p1: 0, p2: 0 };
  const shocks = { p1: 0, p2: 0 };
  let remaining = Array.from({ length: GAME_RULES.TOTAL_CHAIRS }, (_, i) => i + 1);
  return scenario.turns.map((turn, i) => {
    if (turn.isShocked) {
      shocks[turn.chooser] += 1;
      scores[turn.chooser] = 0;
    } else {
      scores[turn.chooser] += turn.chosenChair;
    }
    remaining = remaining.filter((chair) => chair !== turn.chosenChair);
    return {
      turn: i + 1,
      isHumanSetter: turn.chooser !== humanSide,
      chosenChair: turn.chosenChair,
      isShocked: turn.isShocked,
      remainingChairs: [...remaining],
      scores: { ...scores },
      shocks: { ...shocks },
    };
  });
}

describe('Backend Handler Specification Tests', () => {
  beforeEach(() => {
    // callsだけでなく、テストごとに上書きされ得るmockImplementationと「DB」の状態も既定値に戻す
    dynamoSendMock.mockReset();
    dynamoSendMock.mockImplementation((command) => Promise.resolve(defaultDynamoSend(command)));
    dynamoTables['test-matches-table'].clear();
    dynamoTables['test-players-table'].clear();
  });

  it('should get players list properly', async () => {
    const response = await getPlayers({});
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.players).toBeInstanceOf(Array);
    expect(body.players.length).toBeGreaterThan(0);
    expect(body.players[0].playerId).toBeDefined();
    expect(body.players[0].name).toBeDefined();
    expect(body.players[0].type).toBeDefined();
  });

  it('should get leaderboard sorted by rating', async () => {
    const response = await getLeaderboard({});
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.leaderboard).toBeInstanceOf(Array);
    
    const ratings = body.leaderboard.map(p => p.rating);
    const sortedRatings = [...ratings].sort((a, b) => b - a);
    expect(ratings).toEqual(sortedRatings);
  });

  it('should start a match and get results, logs, and save them', async () => {
    const event = {
      body: JSON.stringify({
        player1Id: 'ai-okano',
        player2Id: 'ai-junior',
      }),
    };
    
    const response = await startMatch(event);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    
    expect(body.matchId).toBeDefined();
    // UUIDベースのmatchId(Date.now()由来の衝突しやすいIDではない)であること
    expect(body.matchId).toMatch(/^match-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(body.player1.playerId).toBe('ai-okano');
    expect(body.player2.playerId).toBe('ai-junior');
    expect(body.winner).toBeDefined();
    expect(body.logs).toBeInstanceOf(Array);
    expect(body.logs.length).toBeGreaterThan(0);

    // Retrieve match result using getMatchResult
    const getResultEvent = {
      queryStringParameters: {
        matchId: body.matchId,
      },
    };
    
    const resultResponse = await getMatchResult(getResultEvent);
    expect(resultResponse.statusCode).toBe(200);
    const resultBody = JSON.parse(resultResponse.body);
    expect(resultBody.match.matchId).toBe(body.matchId);
    expect(resultBody.match.player1Id).toBe('ai-okano');

    // 試合終了後のスコアボードがDynamoDBへ記録されていること
    const matchPutCommand = dynamoSendMock.mock.calls
      .map(([command]) => command)
      .find((command) => command.input.TableName === 'test-matches-table');
    expect(matchPutCommand).toBeDefined();
    expect(matchPutCommand.input.Item.matchId).toBe(body.matchId);

    // 勝者・敗者のレーティングもDynamoDBへ(アトミックな加算として)保存されていること
    const playerUpdateCommands = dynamoSendMock.mock.calls
      .map(([command]) => command)
      .filter((command) => command.input.TableName === 'test-players-table' && command.constructor.name === 'UpdateCommand');
    expect(playerUpdateCommands).toHaveLength(2);
    const savedPlayerIds = playerUpdateCommands.map((command) => command.input.Key.playerId).sort();
    expect(savedPlayerIds).toEqual(['ai-junior', 'ai-okano']);
  });

  it('should get matches list properly', async () => {
    const response = await getMatches({});
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.matches).toBeInstanceOf(Array);
  });

  it('getMatchesはScanの全ページを読んで最新50件を返す（issue #525）', async () => {
    const makeMatch = (n) => ({
      matchId: `match-${n}`,
      createdAt: new Date(Date.UTC(2026, 0, 1) + n * 60 * 1000).toISOString(),
    });
    // 60件を3ページに分け、ページ内・ページ間の順序もばらばらにする
    // （37は60と互いに素なので、0〜59が重複なく並び替わる）
    const all = Array.from({ length: 60 }, (_, i) => makeMatch((i * 37) % 60));
    const pages = [all.slice(0, 20), all.slice(20, 40), all.slice(40)];
    const scanInputs = [];
    dynamoSendMock.mockImplementation((command) => {
      if (command.constructor.name !== 'ScanCommand') {
        return Promise.resolve(defaultDynamoSend(command));
      }
      scanInputs.push(command.input);
      const pageIndex = scanInputs.length - 1;
      return Promise.resolve({
        Items: pages[pageIndex],
        ...(pageIndex < pages.length - 1
          ? { LastEvaluatedKey: { matchId: `cursor-${pageIndex}` } }
          : {}),
      });
    });

    const response = await getMatches({});
    const body = JSON.parse(response.body);

    expect(scanInputs).toHaveLength(3);
    expect(scanInputs[1].ExclusiveStartKey).toEqual({ matchId: 'cursor-0' });
    expect(scanInputs[2].ExclusiveStartKey).toEqual({ matchId: 'cursor-1' });
    expect(Object.keys(body)).toEqual(['matches']);
    expect(body.matches.map((m) => m.matchId)).toEqual(
      Array.from({ length: 50 }, (_, i) => `match-${59 - i}`)
    );
  });

  it('getMatchesはScanが上限ページ数を超えたら打ち切ってログへ残す（issue #525）', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let scanCount = 0;
    dynamoSendMock.mockImplementation((command) => {
      if (command.constructor.name !== 'ScanCommand') {
        return Promise.resolve(defaultDynamoSend(command));
      }
      scanCount += 1;
      return Promise.resolve({
        Items: [{ matchId: `match-${scanCount}`, createdAt: '2026-01-01T00:00:00Z' }],
        LastEvaluatedKey: { matchId: `cursor-${scanCount}` },
      });
    });

    const response = await getMatches({});

    expect(response.statusCode).toBe(200);
    expect(scanCount).toBe(10);
    expect(errorSpy).toHaveBeenCalledWith('[OpsError]', expect.stringContaining('loadMatches'));
    errorSpy.mockRestore();
  });

  it('DynamoDB障害時は[OpsError]をログへ出し、degraded付きで初期データを返す（issue #522）', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    dynamoSendMock.mockImplementation(() => Promise.reject(new Error('DynamoDB unavailable')));

    const playersBody = JSON.parse((await getPlayers({})).body);
    expect(playersBody.players.length).toBeGreaterThan(0);
    expect(playersBody.degraded).toBe(true);

    const leaderboardBody = JSON.parse((await getLeaderboard({})).body);
    expect(leaderboardBody.degraded).toBe(true);

    const matchesBody = JSON.parse((await getMatches({})).body);
    expect(matchesBody.matches).toBeInstanceOf(Array);
    expect(matchesBody.degraded).toBe(true);

    const opsErrorCalls = errorSpy.mock.calls.filter(([first]) => first === '[OpsError]');
    const operations = opsErrorCalls.map(([, payload]) => JSON.parse(payload).operation);
    expect(operations).toEqual(['loadPlayers', 'loadPlayers', 'loadMatches']);
    expect(JSON.parse(opsErrorCalls[0][1]).message).toBe('DynamoDB unavailable');
    errorSpy.mockRestore();
  });

  it('DynamoDBが空（未登録）の場合は初期データを返すがdegradedを付けない（issue #522）', async () => {
    const playersBody = JSON.parse((await getPlayers({})).body);
    expect(playersBody.players.length).toBeGreaterThan(0);
    expect(playersBody.degraded).toBeUndefined();

    const matchesBody = JSON.parse((await getMatches({})).body);
    expect(matchesBody.degraded).toBeUndefined();
  });

  it('should fail getMatchResult if matchId is missing or invalid', async () => {
    const responseNoId = await getMatchResult({});
    expect(responseNoId.statusCode).toBe(400);

    const responseInvalidId = await getMatchResult({
      queryStringParameters: { matchId: 'invalid-id' },
    });
    expect(responseInvalidId.statusCode).toBe(404);
  });

  it('should start matches with various AI patterns to increase coverage', async () => {
    // ai-koyabu vs ai-rule-based
    const res1 = await startMatch({
      body: JSON.stringify({ player1Id: 'ai-koyabu', player2Id: 'ai-rule-based' }),
    });
    expect(res1.statusCode).toBe(200);

    // ai-random vs ai-koyabu
    const res2 = await startMatch({
      body: JSON.stringify({ player1Id: 'ai-random', player2Id: 'ai-koyabu' }),
    });
    expect(res2.statusCode).toBe(200);
    
    // startMatch with missing parameters
    const resFail = await startMatch({});
    expect(resFail.statusCode).toBe(400);

    // startMatch with invalid players
    const resInvalid = await startMatch({
      body: JSON.stringify({ player1Id: 'invalid-1', player2Id: 'invalid-2' }),
    });
    expect(resInvalid.statusCode).toBe(404);
  });

  it('should handle getAiMove correctly', async () => {
    const resSet = await getAiMove({
      body: JSON.stringify({ aiPlayerId: 'ai-okano', role: 'set', remainingChairs: [1, 2, 3] })
    });
    expect(resSet.statusCode).toBe(200);

    const resChoose = await getAiMove({
      body: JSON.stringify({ aiPlayerId: 'ai-okano', role: 'choose', remainingChairs: [1, 2, 3] })
    });
    expect(resChoose.statusCode).toBe(200);

    const resOkanoChooseEmpty = await getAiMove({
      body: JSON.stringify({ aiPlayerId: 'ai-okano', role: 'choose', remainingChairs: [1, 2] })
    });
    expect(resOkanoChooseEmpty.statusCode).toBe(200);

    const resMissing = await getAiMove({});
    expect(resMissing.statusCode).toBe(400);

    const resError = await getAiMove({ body: '{invalid-json}' });
    expect(resError.statusCode).toBe(500);
  });

  // issue #160: キャラクターAIの「選ぶ」/「仕掛ける」ロジックが完全決定的で、
  // 数ターンで人間に読み切られてしまっていた問題の回帰テスト。
  // 各AIについて、単一の値に固定されないこと(乱択が効いていること)と、
  // 性格に見合った偏り(重み付け)が統計的に確認できることを検証する。
  describe('personality AI choices are weighted-random rather than fully deterministic (issue #160)', () => {
    const ALL_CHAIRS = Array.from({ length: 12 }, (_, i) => i + 1);
    const SAMPLE_SIZE = 300;

    async function sampleChosenChairs(aiPlayerId, remainingChairs = ALL_CHAIRS) {
      const chosen = [];
      for (let i = 0; i < SAMPLE_SIZE; i++) {
        const res = await getAiMove({
          body: JSON.stringify({ aiPlayerId, role: 'choose', remainingChairs })
        });
        chosen.push(JSON.parse(res.body).chosenChair);
      }
      return chosen;
    }

    async function sampleSetChairs(aiPlayerId, remainingChairs = ALL_CHAIRS) {
      const chosen = [];
      for (let i = 0; i < SAMPLE_SIZE; i++) {
        const res = await getAiMove({
          body: JSON.stringify({ aiPlayerId, role: 'set', remainingChairs })
        });
        chosen.push(JSON.parse(res.body).setChairs[0]);
      }
      return chosen;
    }

    it('ai-okano favors high-value chairs when choosing, but is not always the max (occasional wildcard gamble)', async () => {
      const chosen = await sampleChosenChairs('ai-okano');
      expect(new Set(chosen).size).toBeGreaterThan(1);
      const average = chosen.reduce((a, b) => a + b, 0) / chosen.length;
      expect(average).toBeGreaterThan(8);
      // 一様ランダム(15%)の博打枠があるため、低得点椅子が選ばれることもある
      expect(chosen.some(c => c <= 4)).toBe(true);
    });

    it('ai-koyabu favors low-value chairs when choosing, but is not always the exact minimum', async () => {
      const chosen = await sampleChosenChairs('ai-koyabu');
      expect(new Set(chosen).size).toBeGreaterThan(1);
      const average = chosen.reduce((a, b) => a + b, 0) / chosen.length;
      expect(average).toBeLessThan(5);
    });

    it('ai-junior favors chairs near the median when choosing, avoiding both extremes', async () => {
      const chosen = await sampleChosenChairs('ai-junior');
      expect(new Set(chosen).size).toBeGreaterThan(1);
      const extremeRatio = chosen.filter(c => c <= 2 || c >= 11).length / chosen.length;
      expect(extremeRatio).toBeLessThan(0.2);
    });

    it('ai-rule-based chooses chairs with probability proportional to their value, not a fixed median', async () => {
      const chosen = await sampleChosenChairs('ai-rule-based');
      expect(new Set(chosen).size).toBeGreaterThan(1);
      const average = chosen.reduce((a, b) => a + b, 0) / chosen.length;
      expect(average).toBeGreaterThan(6.5);
    });

    it('ai-junior sets traps near the median instead of a uniformly random position (differentiated from ai-random)', async () => {
      const setChairs = await sampleSetChairs('ai-junior');
      expect(new Set(setChairs).size).toBeGreaterThan(1);
      const extremeRatio = setChairs.filter(c => c <= 2 || c >= 11).length / setChairs.length;
      expect(extremeRatio).toBeLessThan(0.2);
    });

    it('ai-rule-based sets traps with probability proportional to chair value, instead of always the single highest chair', async () => {
      const setChairs = await sampleSetChairs('ai-rule-based');
      expect(new Set(setChairs).size).toBeGreaterThan(1);
    });
  });

  // issue #161: /ai-moveに対局状態(スコア・感電回数)を渡すことで、
  // 明白な局面(あと1回の感電で敗北/安全策で逃げ切れば勝利)でAIの選択が
  // 実際に変化することを検証する。
  describe('ai-move considers match state (score/shocks) when provided (issue #161)', () => {
    it('rejects non-integer or negative selfScore/opponentScore/selfShocks/opponentShocks', async () => {
      const resNegative = await getAiMove({
        body: JSON.stringify({ aiPlayerId: 'ai-nash', role: 'choose', remainingChairs: [1, 2], selfScore: -1 })
      });
      expect(resNegative.statusCode).toBe(400);

      const resNonInteger = await getAiMove({
        body: JSON.stringify({ aiPlayerId: 'ai-nash', role: 'choose', remainingChairs: [1, 2], opponentShocks: 1.5 })
      });
      expect(resNonInteger.statusCode).toBe(400);
    });

    it('falls back to the state-agnostic logic when match state is omitted (backward compatible)', async () => {
      const res = await getAiMove({
        body: JSON.stringify({ aiPlayerId: 'ai-nash', role: 'choose', remainingChairs: [1, 2, 3] })
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body).chosenChair).toBeGreaterThanOrEqual(1);
    });

    it('ai-nash choosing a chair no longer favors the highest value once it already has enough to win with a much lower one', async () => {
      // selfScoreが38(勝利まであと2点)の場合、椅子3も椅子12も「勝つのに
      // 十分」という点で実効価値が同じ(2に切り詰められる)はずなので、
      // 対局状態を考慮しない場合は99%以上椅子12に偏るところ、
      // 椅子3が無視できない頻度で選ばれるようになるはず。
      let chair3Count = 0;
      const trials = 40;
      for (let i = 0; i < trials; i++) {
        const res = await getAiMove({
          body: JSON.stringify({
            aiPlayerId: 'ai-nash', role: 'choose', remainingChairs: [3, 12], selfScore: 38,
          })
        });
        if (JSON.parse(res.body).chosenChair === 3) chair3Count++;
      }
      expect(chair3Count / trials).toBeGreaterThan(0.25);
    });

    it('ai-nash setting a trap switches to "kill mode" reasoning when the opponent is one shock away from losing', async () => {
      const res = await getAiMove({
        body: JSON.stringify({
          aiPlayerId: 'ai-nash', role: 'set', remainingChairs: [1, 2, 3, 4, 5],
          opponentShocks: GAME_RULES.MAX_SHOCKS - 1,
        })
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body).reasoning).toContain('あと1回の感電で敗北');
    });

    it('ai-rule-based choosing a chair no longer favors the highest value once it already has enough to win with a much lower one', async () => {
      let chair3Count = 0;
      const trials = 200;
      for (let i = 0; i < trials; i++) {
        const res = await getAiMove({
          body: JSON.stringify({
            aiPlayerId: 'ai-rule-based', role: 'choose', remainingChairs: [3, 12], selfScore: 38,
          })
        });
        if (JSON.parse(res.body).chosenChair === 3) chair3Count++;
      }
      expect(chair3Count / trials).toBeGreaterThan(0.3);
    });

    it('ai-rule-based setting a trap switches to "kill mode" reasoning when the opponent is one shock away from losing', async () => {
      const res = await getAiMove({
        body: JSON.stringify({
          aiPlayerId: 'ai-rule-based', role: 'set', remainingChairs: [1, 2, 3, 4, 5],
          opponentShocks: GAME_RULES.MAX_SHOCKS - 1,
        })
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body).reasoning).toContain('仕留めることを優先');
    });
  });

  // issue #167: 対戦中に観測した相手(人間)の行動傾向をopponentHistoryとして
  // /ai-moveへ渡せるようにする(相手モデリング)。
  describe('ai-move considers opponent history (issue #167)', () => {
    const chairs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

    it('falls back to the standard logic when opponentHistory is omitted (backward compatible)', async () => {
      const res = await getAiMove({
        body: JSON.stringify({ aiPlayerId: 'ai-nash', role: 'set', remainingChairs: chairs })
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body).setChairs).toHaveLength(1);
    });

    it('accepts a well-formed opponentHistory and reflects it in the resulting setChairs distribution', async () => {
      const opponentHistory = {
        chooserActions: Array.from({ length: 8 }, () => ({ chosenChair: 11, availableChairs: chairs })),
      };
      let highTargetCount = 0;
      const trials = 100;
      for (let i = 0; i < trials; i++) {
        const res = await getAiMove({
          body: JSON.stringify({ aiPlayerId: 'ai-nash', role: 'set', remainingChairs: chairs, opponentHistory })
        });
        expect(res.statusCode).toBe(200);
        if (JSON.parse(res.body).setChairs[0] >= 10) highTargetCount++;
      }
      expect(highTargetCount / trials).toBeGreaterThan(0.9);
    });

    it('rejects opponentHistory entries with a chosenChair that is not included in availableChairs', async () => {
      const res = await getAiMove({
        body: JSON.stringify({
          aiPlayerId: 'ai-nash', role: 'set', remainingChairs: chairs,
          opponentHistory: { chooserActions: [{ chosenChair: 11, availableChairs: [1, 2, 3] }] },
        })
      });
      expect(res.statusCode).toBe(400);
    });

    it('rejects opponentHistory entries with an out-of-range or non-integer chosenChair', async () => {
      const res = await getAiMove({
        body: JSON.stringify({
          aiPlayerId: 'ai-nash', role: 'set', remainingChairs: chairs,
          opponentHistory: { chooserActions: [{ chosenChair: 999, availableChairs: chairs }] },
        })
      });
      expect(res.statusCode).toBe(400);
    });

    it('rejects a malformed opponentHistory shape (not an object, or setterActions/chooserActions not arrays)', async () => {
      const resNotObject = await getAiMove({
        body: JSON.stringify({ aiPlayerId: 'ai-nash', role: 'set', remainingChairs: chairs, opponentHistory: 'not-an-object' })
      });
      expect(resNotObject.statusCode).toBe(400);

      const resNotArray = await getAiMove({
        body: JSON.stringify({
          aiPlayerId: 'ai-nash', role: 'set', remainingChairs: chairs,
          opponentHistory: { setterActions: 'not-an-array' },
        })
      });
      expect(resNotArray.statusCode).toBe(400);
    });
  });

  it('should reject getAiMove with an invalid remainingChairs/role (regression test for NaN/crash on empty array)', async () => {
    const resEmptyChairs = await getAiMove({
      body: JSON.stringify({ aiPlayerId: 'ai-nash', role: 'set', remainingChairs: [] })
    });
    expect(resEmptyChairs.statusCode).toBe(400);

    const resOutOfRangeChair = await getAiMove({
      body: JSON.stringify({ aiPlayerId: 'ai-okano', role: 'set', remainingChairs: [1, 999] })
    });
    expect(resOutOfRangeChair.statusCode).toBe(400);

    const resNonIntegerChair = await getAiMove({
      body: JSON.stringify({ aiPlayerId: 'ai-okano', role: 'set', remainingChairs: [1.5] })
    });
    expect(resNonIntegerChair.statusCode).toBe(400);

    const resInvalidRole = await getAiMove({
      body: JSON.stringify({ aiPlayerId: 'ai-okano', role: 'stand', remainingChairs: [1, 2] })
    });
    expect(resInvalidRole.statusCode).toBe(400);
  });

  it('should handle startMatch error', async () => {
    const resError = await startMatch({ body: '{invalid-json}' });
    expect(resError.statusCode).toBe(500);
  });

  it('restricts CORS to the allowed origins (issue #536)', async () => {
    const allowed = await getPlayers({ headers: { origin: 'https://bamiyanapp.github.io' } });
    expect(allowed.headers['Access-Control-Allow-Origin']).toBe('https://bamiyanapp.github.io');

    const local = await getPlayers({ headers: { Origin: 'http://localhost:3000' } });
    expect(local.headers['Access-Control-Allow-Origin']).toBe('http://localhost:3000');

    const disallowed = await getPlayers({ headers: { origin: 'https://example.com' } });
    expect(disallowed.headers['Access-Control-Allow-Origin']).not.toBe('*');
    expect(disallowed.headers['Access-Control-Allow-Origin']).not.toBe('https://example.com');
  });

  it('should handle saveMatch correctly', async () => {
    // Missing parameters
    const resMissing = await saveMatch({});
    expect(resMissing.statusCode).toBe(400);

    // Invalid players
    const resInvalid = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-1',
        player1Id: 'invalid-1',
        player2Id: 'invalid-2',
        winnerId: 'invalid-1',
        scores: { p1: 1, p2: 0 },
        shocks: { p1: 0, p2: 0 },
        logs: []
      })
    });
    expect(resInvalid.statusCode).toBe(404);

    // Human vs AI
    const resSuccess = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-match-id',
        player1Id: 'human',
        player2Id: 'ai-okano',
        winnerId: 'human',
        scores: { p1: 40, p2: 32 },
        shocks: { p1: 0, p2: 0 },
        logs: scenarioLogs('score-win-p1')
      })
    });
    expect(resSuccess.statusCode).toBe(200);

    // 試合終了後のスコアボードがDynamoDBへ記録されていること
    // (人間対AIは、試合のPutとAIレーティングのUpdateを1つのトランザクションで書く)
    const txCommand = dynamoSendMock.mock.calls.at(-1)[0];
    expect(txCommand.input.TransactItems[0].Put.TableName).toBe('test-matches-table');
    expect(txCommand.input.TransactItems[0].Put.Item.matchId).toBe('test-match-id');

    // AI vs Human
    const resSuccess2 = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-match-id-2',
        player1Id: 'ai-okano',
        player2Id: 'human',
        winnerId: 'human',
        scores: { p1: 35, p2: 40 },
        shocks: { p1: 0, p2: 0 },
        logs: scenarioLogs('score-win-p2', 'p2')
      })
    });
    expect(resSuccess2.statusCode).toBe(200);

    // AI vs AI Draw
    const resDraw = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-draw',
        player1Id: 'ai-koyabu',
        player2Id: 'ai-junior',
        winnerId: 'draw',
        scores: { p1: 10, p2: 10 },
        shocks: { p1: 1, p2: 1 },
        logs: []
      })
    });
    expect(resDraw.statusCode).toBe(200);
  });

  it('should accept a local PVP match (p1 vs p2) without 404ing and without updating any player rating', async () => {
    const putCallsBefore = dynamoSendMock.mock.calls.filter(
      ([command]) => command.constructor.name === 'PutCommand' && command.input.TableName === 'test-players-table'
    ).length;

    const res = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-pvp-match-id',
        player1Id: 'p1',
        player2Id: 'p2',
        winnerId: 'p1',
        scores: { p1: 20, p2: 10 },
        shocks: { p1: 0, p2: 1 },
        logs: []
      })
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.success).toBe(true);
    expect(body.match.ratingDiff).toBe(0);
    expect(body.match.aiRatingDiff).toBeNull();

    // 試合記録はDynamoDBへ保存される
    const putCommand = dynamoSendMock.mock.calls.at(-1)[0];
    expect(putCommand.input.TableName).toBe('test-matches-table');
    expect(putCommand.input.Item.matchId).toBe('test-pvp-match-id');

    // p1/p2はどちらもレーティングを持たない疑似プレイヤーのため、
    // players-tableへの書き込みは一切発生しない
    const putCallsAfter = dynamoSendMock.mock.calls.filter(
      ([command]) => command.constructor.name === 'PutCommand' && command.input.TableName === 'test-players-table'
    ).length;
    expect(putCallsAfter).toBe(putCallsBefore);
  });

  it('should handle saveMatch error', async () => {
    const resError = await saveMatch({ body: '{invalid-json}' });
    expect(resError.statusCode).toBe(500);
  });

  it('does not leak rating mutations between independent saveMatch calls when DynamoDB reads always miss (fallback must return copies of seed data, not shared references)', async () => {
    // GetCommandを常にミスさせ、毎回シードデータへのフォールバックを強制する
    dynamoSendMock.mockImplementation(async (command) => {
      if (command.constructor.name === 'GetCommand') return {};
      return defaultDynamoSend(command);
    });

    const playHumanVsOkano = async (matchId) => {
      const res = await saveMatch({
        body: JSON.stringify({
          matchId,
          player1Id: 'human',
          player2Id: 'ai-okano',
          winnerId: 'ai-okano',
          scores: { p1: 35, p2: 40 },
          shocks: { p1: 0, p2: 0 },
          logs: scenarioLogs('score-win-p2'),
        }),
      });
      return JSON.parse(res.body).match.ratingDiff;
    };

    const ratingDiff1 = await playHumanVsOkano('regression-match-1');
    const ratingDiff2 = await playHumanVsOkano('regression-match-2');

    // フォールバックが共有オブジェクトへの参照を返していると、1回目の呼び出しで
    // ai-okanoのratingが書き換わったままになり、2回目のratingDiffが変わってしまう。
    expect(ratingDiff2).toBe(ratingDiff1);
  });

  it('should reject saveMatch when winnerId does not match either player (rating manipulation guard)', async () => {
    const res = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-forged-winner',
        player1Id: 'ai-okano',
        player2Id: 'ai-junior',
        winnerId: 'ai-nash', // 対戦していない第三者のplayerIdを勝者として詐称
        scores: { p1: 10, p2: 5 },
        shocks: { p1: 0, p2: 1 },
        logs: [],
      }),
    });

    expect(res.statusCode).toBe(400);
    expect(dynamoSendMock).not.toHaveBeenCalled();
  });

  it('should reject saveMatch with a malformed scores/shocks shape', async () => {
    const resBadScores = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-bad-scores',
        player1Id: 'ai-okano',
        player2Id: 'ai-junior',
        winnerId: 'ai-okano',
        scores: { p1: -1, p2: 5 },
      }),
    });
    expect(resBadScores.statusCode).toBe(400);

    const resBadShocks = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-bad-shocks',
        player1Id: 'ai-okano',
        player2Id: 'ai-junior',
        winnerId: 'ai-okano',
        shocks: { p1: 'zero', p2: 0 },
      }),
    });
    expect(resBadShocks.statusCode).toBe(400);
  });

  it('should reject saveMatch with an invalid mode value', async () => {
    const res = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-bad-mode',
        player1Id: 'ai-okano',
        player2Id: 'ai-junior',
        winnerId: 'ai-okano',
        mode: 'not-a-real-mode',
      }),
    });
    expect(res.statusCode).toBe(400);
  });

  it('should persist a provided mode to DynamoDB so the frontend does not have to infer it from matchId', async () => {
    const res = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-mode-pvp',
        player1Id: 'p1',
        player2Id: 'p2',
        winnerId: 'p1',
        mode: 'pvp',
      }),
    });
    expect(res.statusCode).toBe(200);

    const putCommand = dynamoSendMock.mock.calls.at(-1)[0];
    expect(putCommand.input.Item.matchId).toBe('test-mode-pvp');
    expect(putCommand.input.Item.mode).toBe('pvp');
  });

  it('should reject saveMatch logs with an out-of-range or duplicate chosenChair', async () => {
    const resOutOfRange = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-bad-chair',
        player1Id: 'ai-okano',
        player2Id: 'ai-junior',
        winnerId: 'ai-okano',
        logs: [{ turn: 1, chosenChair: 999 }],
      }),
    });
    expect(resOutOfRange.statusCode).toBe(400);

    const resDuplicate = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-duplicate-chair',
        player1Id: 'ai-okano',
        player2Id: 'ai-junior',
        winnerId: 'ai-okano',
        logs: [{ turn: 1, chosenChair: 3 }, { turn: 2, chosenChair: 3 }],
      }),
    });
    expect(resDuplicate.statusCode).toBe(400);
  });

  it('rejects a rated match whose declared winner contradicts the replayed logs (issue #523)', async () => {
    const res = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-replay-forged-winner',
        player1Id: 'human',
        player2Id: 'ai-okano',
        // ログ上はp2（AI）の勝ちだが、人間の勝ちと申告する
        winnerId: 'human',
        scores: { p1: 35, p2: 40 },
        shocks: { p1: 0, p2: 0 },
        logs: scenarioLogs('score-win-p2'),
      }),
    });
    expect(res.statusCode).toBe(400);
    expect(dynamoSendMock.mock.calls.some(([c]) => c.constructor.name === 'TransactWriteCommand')).toBe(false);
  });

  it('rejects a rated match with tampered scores, missing logs, or logs past the decision (issue #523)', async () => {
    const base = {
      player1Id: 'human',
      player2Id: 'ai-okano',
      winnerId: 'human',
      scores: { p1: 40, p2: 32 },
      shocks: { p1: 0, p2: 0 },
      logs: scenarioLogs('score-win-p1'),
    };
    const tampered = await saveMatch({
      body: JSON.stringify({ ...base, matchId: 'test-replay-tampered', scores: { p1: 40, p2: 0 } }),
    });
    expect(tampered.statusCode).toBe(400);

    const missing = await saveMatch({
      body: JSON.stringify({ ...base, matchId: 'test-replay-missing-logs', logs: undefined }),
    });
    expect(missing.statusCode).toBe(400);

    const extraLogs = [...base.logs, {
      turn: base.logs.length + 1, isHumanSetter: true, chosenChair: 3, isShocked: false,
    }];
    const extra = await saveMatch({
      body: JSON.stringify({ ...base, matchId: 'test-replay-extra-log', logs: extraLogs }),
    });
    expect(extra.statusCode).toBe(400);
  });

  it('accepts a rated draw whose logs replay to a draw (issue #523)', async () => {
    const res = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-replay-draw',
        player1Id: 'human',
        player2Id: 'ai-okano',
        winnerId: 'draw',
        scores: { p1: 36, p2: 36 },
        shocks: { p1: 0, p2: 0 },
        logs: scenarioLogs('draw'),
      }),
    });
    expect(res.statusCode).toBe(200);
  });

  it('should persist the AI rating update to DynamoDB when saveMatch succeeds', async () => {
    await saveMatch({
      body: JSON.stringify({
        matchId: 'test-rating-persisted',
        player1Id: 'human',
        player2Id: 'ai-okano',
        winnerId: 'ai-okano',
        scores: { p1: 35, p2: 40 },
        shocks: { p1: 0, p2: 0 },
        logs: scenarioLogs('score-win-p2'),
      }),
    });

    const txCommand = dynamoSendMock.mock.calls
      .map(([command]) => command)
      .find((command) => command.constructor.name === 'TransactWriteCommand');
    const playerUpdate = txCommand.input.TransactItems.find((item) => item.Update);
    expect(playerUpdate.Update.TableName).toBe('test-players-table');
    expect(playerUpdate.Update.Key.playerId).toBe('ai-okano');
  });

  it('returns a signed aiRatingDiff from the AI\'s perspective so the frontend can show before/after rating without guessing the sign', async () => {
    const resAiWins = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-ai-rating-diff-win',
        player1Id: 'human',
        player2Id: 'ai-okano',
        winnerId: 'ai-okano',
        scores: { p1: 35, p2: 40 },
        shocks: { p1: 0, p2: 0 },
        logs: scenarioLogs('score-win-p2'),
      }),
    });
    const winBody = JSON.parse(resAiWins.body);
    expect(winBody.match.aiRatingDiff).toBeGreaterThan(0);

    const resAiLoses = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-ai-rating-diff-loss',
        player1Id: 'human',
        player2Id: 'ai-junior',
        winnerId: 'human',
        scores: { p1: 40, p2: 32 },
        shocks: { p1: 0, p2: 0 },
        logs: scenarioLogs('score-win-p1'),
      }),
    });
    const lossBody = JSON.parse(resAiLoses.body);
    expect(lossBody.match.aiRatingDiff).toBeLessThan(0);
  });

  const findPlayer = async (playerId) => {
    const res = await getPlayers({});
    const players = JSON.parse(res.body).players;
    return players.find((p) => p.playerId === playerId);
  };

  it('does not lose either rating update when two saveMatch calls for the same AI are processed concurrently (lost update regression test)', async () => {
    // 同一AI(ai-koyabu)に対する2試合をほぼ同時に保存する。read-modify-write方式
    // (無条件PutCommandでの全属性上書き)だと後勝ちで一方のwinCount/matchCount加算が
    // 失われるが、アトミックなUpdateCommandであればどちらも反映されるはず。
    const before = await findPlayer('ai-koyabu');

    await Promise.all([
      saveMatch({
        body: JSON.stringify({
          matchId: 'test-concurrent-1',
          player1Id: 'human',
          player2Id: 'ai-koyabu',
          winnerId: 'ai-koyabu',
          scores: { p1: 35, p2: 40 },
          shocks: { p1: 0, p2: 0 },
          logs: scenarioLogs('score-win-p2'),
        }),
      }),
      saveMatch({
        body: JSON.stringify({
          matchId: 'test-concurrent-2',
          player1Id: 'human',
          player2Id: 'ai-koyabu',
          winnerId: 'ai-koyabu',
          scores: { p1: 35, p2: 40 },
          shocks: { p1: 0, p2: 0 },
          logs: scenarioLogs('score-win-p2'),
        }),
      }),
    ]);

    const after = await findPlayer('ai-koyabu');
    expect(after.matchCount).toBe(before.matchCount + 2);
    expect(after.winCount).toBe(before.winCount + 2);
  });

  it('does not overwrite an existing match record when a duplicate matchId is saved (matchId collision guard)', async () => {
    const first = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-duplicate-matchid',
        player1Id: 'ai-okano',
        player2Id: 'ai-junior',
        winnerId: 'ai-okano',
        logs: [],
      }),
    });
    expect(first.statusCode).toBe(200);

    // 同一matchIdで別内容の試合を保存しようとしても、既存のレコードは上書きされない
    const second = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-duplicate-matchid',
        player1Id: 'ai-junior',
        player2Id: 'ai-okano',
        winnerId: 'ai-junior',
        logs: [],
      }),
    });
    expect(second.statusCode).toBe(200);

    const result = await getMatchResult({ queryStringParameters: { matchId: 'test-duplicate-matchid' } });
    const resultBody = JSON.parse(result.body);
    expect(resultBody.match.winnerId).toBe('ai-okano');
  });

  it('does not add the AI rating twice when the same matchId is re-sent (idempotent save, #520)', async () => {
    const payload = {
      matchId: 'test-idempotent',
      player1Id: 'human',
      player2Id: 'ai-nash',
      winnerId: 'ai-nash',
      scores: { p1: 35, p2: 40 },
      shocks: { p1: 0, p2: 0 },
      logs: scenarioLogs('score-win-p2'),
    };
    const before = await findPlayer('ai-nash');

    const first = await saveMatch({ body: JSON.stringify(payload) });
    const second = await saveMatch({ body: JSON.stringify(payload) });

    expect(first.statusCode).toBe(200);
    expect(JSON.parse(first.body).duplicate).toBeUndefined();
    expect(second.statusCode).toBe(200);
    const secondBody = JSON.parse(second.body);
    expect(secondBody.duplicate).toBe(true);
    expect(secondBody.match.aiRatingDiff).toBe(JSON.parse(first.body).match.aiRatingDiff);

    const after = await findPlayer('ai-nash');
    expect(after.matchCount).toBe(before.matchCount + 1);
    expect(after.winCount).toBe(before.winCount + 1);
  });

  it('returns 500 and records nothing when the transactional write fails unexpectedly', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    dynamoSendMock.mockImplementation((command) => {
      if (command.constructor.name === 'TransactWriteCommand') {
        return Promise.reject(Object.assign(new Error('AccessDenied'), { name: 'AccessDeniedException' }));
      }
      return Promise.resolve(defaultDynamoSend(command));
    });

    const res = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-tx-failure',
        player1Id: 'human',
        player2Id: 'ai-okano',
        winnerId: 'human',
        scores: { p1: 40, p2: 32 },
        shocks: { p1: 0, p2: 0 },
        logs: scenarioLogs('score-win-p1'),
      }),
    });

    expect(res.statusCode).toBe(500);
    expect(dynamoTables['test-matches-table'].has('test-tx-failure')).toBe(false);
    errorSpy.mockRestore();
  });

  it('does not rate-update PvP matches and treats a re-sent PvP matchId as a duplicate', async () => {
    const payload = { matchId: 'test-pvp-dup', player1Id: 'p1', player2Id: 'p2', winnerId: 'p1', mode: 'pvp', logs: [] };

    const first = await saveMatch({ body: JSON.stringify(payload) });
    const second = await saveMatch({ body: JSON.stringify(payload) });

    expect(first.statusCode).toBe(200);
    expect(JSON.parse(second.body).duplicate).toBe(true);
    expect(dynamoSendMock.mock.calls.some(([c]) => c.constructor.name === 'TransactWriteCommand')).toBe(false);
  });

  it('should read players/matches from DynamoDB when data is already present', async () => {
    const dbPlayer = {
      playerId: 'ai-okano',
      name: 'DB版岡野',
      type: 'personality',
      rating: 9999,
      winCount: 1,
      matchCount: 1,
      updatedAt: new Date().toISOString(),
    };
    const dbMatch = {
      matchId: 'db-match-1',
      player1Id: 'ai-okano',
      player2Id: 'ai-junior',
      winnerId: 'ai-okano',
      createdAt: new Date().toISOString(),
    };

    dynamoTables['test-players-table'].set(dbPlayer.playerId, dbPlayer);
    dynamoTables['test-matches-table'].set(dbMatch.matchId, dbMatch);

    const playersRes = await getPlayers({});
    expect(JSON.parse(playersRes.body).players).toEqual([dbPlayer]);

    const leaderboardRes = await getLeaderboard({});
    expect(JSON.parse(leaderboardRes.body).leaderboard).toEqual([dbPlayer]);

    const matchesRes = await getMatches({});
    expect(JSON.parse(matchesRes.body).matches).toEqual([dbMatch]);

    const matchResultRes = await getMatchResult({ queryStringParameters: { matchId: 'db-match-1' } });
    expect(JSON.parse(matchResultRes.body).match).toEqual(dbMatch);
  });

  it('should record a non-rated match to DynamoDB even when optional fields (scores/shocks/logs) are omitted', async () => {
    // レーティング変動が起きる試合ではlogsが必須になる（issue #523）ため、
    // 省略できるのはPvP等の非レーティング試合に限る。
    const res = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-missing-optional-fields',
        player1Id: 'p1',
        player2Id: 'p2',
        winnerId: 'p1',
        mode: 'pvp',
      })
    });

    expect(res.statusCode).toBe(200);
    const putCommand = dynamoSendMock.mock.calls.at(-1)[0];
    expect(putCommand.input.Item.matchId).toBe('test-missing-optional-fields');
  });

  it('should still return the match result even if recording to DynamoDB fails', async () => {
    // player取得/保存が何回発生しても、試合記録(matches table)への書き込みだけが失敗するようにする
    dynamoSendMock.mockImplementation(async (command) => {
      if (command.input.TableName === 'test-matches-table' && command.constructor.name === 'PutCommand') {
        throw new Error('DynamoDB unavailable');
      }
      return defaultDynamoSend(command);
    });

    const res = await saveMatch({
      body: JSON.stringify({
        matchId: 'test-dynamo-failure',
        player1Id: 'human',
        player2Id: 'ai-okano',
        winnerId: 'human',
        scores: { p1: 40, p2: 32 },
        shocks: { p1: 0, p2: 0 },
        logs: scenarioLogs('score-win-p1')
      })
    });

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).success).toBe(true);
  });

  it('should generate mock commentary for specific actions', async () => {
    const originalEnv = process.env.GEMINI_API;
    delete process.env.GEMINI_API;

    const resShocked = await generateCommentary({
      body: JSON.stringify({ action: { isShocked: true } })
    });
    expect(JSON.parse(resShocked.body).commentary).toContain('痛恨のビリビリ');

    const resChosen = await generateCommentary({
      body: JSON.stringify({ action: { chosenChair: 5 } })
    });
    expect(JSON.parse(resChosen.body).commentary).toContain('5番の椅子で勝負に出た');

    process.env.GEMINI_API = originalEnv;
  });

  it('should handle generateCommentary correctly (no API key scenario)', async () => {
    // GEMINI_API未設定時は200でモック解説を返す
    const originalEnv = process.env.GEMINI_API;
    delete process.env.GEMINI_API;

    const res = await generateCommentary({
      body: JSON.stringify({
        gameState: {},
        action: {}
      })
    });
    expect(res.statusCode).toBe(200);

    process.env.GEMINI_API = originalEnv;

    // GEMINI_API設定時の実際のGemini呼び出し(成功/失敗/タイムアウト)は
    // commentary.test.jsでfetchをモックした上で決定的に検証済み。
    // ここでダミーキーのまま実ネットワーク呼び出しを行うと、CI環境の
    // ネットワーク条件次第でCOMMENTARY_TIMEOUT_MS(5000ms)の内部タイムアウトと
    // vitestの既定テストタイムアウト(5000ms)が競合し断続的に失敗することを
    // 実際のCI実行で確認した。そのため、ここでは不正なJSONボディの
    // 異常系のみを検証する。
    const resError = await generateCommentary({ body: '{invalid-json}' });
    expect(resError.statusCode).toBe(500);
  });

  it('should start a match with nash AI player', async () => {
    const event = {
      body: JSON.stringify({
        player1Id: 'ai-nash',
        player2Id: 'ai-okano',
      }),
    };

    const response = await startMatch(event);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);

    expect(body.matchId).toBeDefined();
    expect(body.logs.length).toBeGreaterThan(0);
  });

  it('should reset score to 0 when a player gets electric shocked', async () => {
    const event = {
      body: JSON.stringify({
        player1Id: 'ai-okano',
        player2Id: 'ai-junior',
      }),
    };
    
    const response = await startMatch(event);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    
    // 対戦ログを巡回し、感電（isShocked: true）したターンの状態を確認
    for (const log of body.logs) {
      if (log.isShocked) {
        if (log.turn % 2 !== 0) {
          // 奇数ターン：Player 1 (setter) が設置、Player 2 (chooser) が選択
          // よって、感電した Player 2 のそのターン時点のスコアは 0 になっているべき
          expect(log.scores.p2).toBe(0);
        } else {
          // 偶数ターン：Player 2 (setter) が設置、Player 1 (chooser) が選択
          // よって、感電した Player 1 のそのターン時点のスコアは 0 になっているべき
          expect(log.scores.p1).toBe(0);
        }
      }
    }
  });

  it('should handle a draw reached via chair exhaustion inside startMatch itself (regression test for the untested draw branch)', async () => {
    // Math.randomを固定値ではなく実際の乱数列を記録・再生することで、
    // ai-nash対ai-koyabuの対戦が椅子枯渇による引き分け(スコア・感電数とも同点)で
    // 終わることを再現する。issue #166(感電コストを利得に組み込み、終盤は
    // 先読みで手を決定するようアルゴリズムを変更)以降、単一の固定値では
    // 引き分けを再現できなくなったため、実際に引き分けとなった対局の
    // Math.random()呼び出し列をそのまま採用している。
    const drawReproducingRandomSequence = [
      0.150284, 0.131594, 0.247812, 0.836938, 0.680924, 0.562651, 0.553427, 0.107179,
      0.164959, 0.895648, 0.581125, 0.484612, 0.975457, 0.584361, 0.104241, 0.689166,
      0.754875, 0.068822, 0.084242, 0.111021, 0.828569, 0.222993, 0.914991, 0.505730,
      0.298726, 0.901487, 0.566515, 0.915971, 0.333900, 0.691299, 0.968917, 0.469860,
      0.817777, 0.687139, 0.212204, 0.200577, 0.475817, 0.284964, 0.652860, 0.196925,
      0.686728, 0.955828, 0.343590, 0.168987, 0.311342, 0.942268, 0.668731, 0.141719,
      0.918735, 0.263277, 0.526230, 0.462719, 0.070446, 0.437175, 0.303278, 0.640973,
      0.161824, 0.090496, 0.535477, 0.957955, 0.220476, 0.504911, 0.275928, 0.751717,
      0.274390, 0.990900, 0.504575, 0.086700, 0.352636, 0.954341, 0.884740, 0.413152,
      0.257691, 0.147494, 0.300951, 0.388502, 0.293852, 0.024594, 0.194105, 0.305498,
      0.418371, 0.113107, 0.593310, 0.295101, 0.731854, 0.640353, 0.555065, 0.023448,
      0.802336, 0.044186, 0.420852, 0.030018, 0.280600, 0.368238, 0.336660, 0.480881,
      0.462372, 0.633125, 0.069732, 0.863868, 0.766570, 0.254072, 0.839392, 0.973367,
      0.824477, 0.264333, 0.610537, 0.546863, 0.162953, 0.190259, 0.087525, 0.624411,
      0.960900, 0.889017, 0.283512, 0.716825, 0.874589, 0.429560, 0.801814, 0.962961,
      0.885705, 0.759873, 0.603731, 0.372369, 0.758541, 0.610806, 0.608901, 0.577996,
      0.796853, 0.307400, 0.905241, 0.320077, 0.289127, 0.061220, 0.147128, 0.039680,
      0.648852, 0.094227, 0.202742,
    ];
    let callIndex = 0;
    const randomSpy = vi.spyOn(Math, 'random').mockImplementation(
      () => drawReproducingRandomSequence[callIndex++ % drawReproducingRandomSequence.length]
    );

    try {
      const response = await startMatch({
        body: JSON.stringify({ player1Id: 'ai-nash', player2Id: 'ai-koyabu' }),
      });
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);

      expect(body.winner).toBe('draw');
      expect(body.ratingDiff).toBe(0);
      expect(body.scores.p1).toBe(body.scores.p2);
      expect(body.shocks.p1).toBe(body.shocks.p2);

      // 引き分け時は両プレイヤーのレーティングがDynamoDBへ保存されていること
      const playerUpdateCommands = dynamoSendMock.mock.calls
        .map(([command]) => command)
        .filter((command) => command.input.TableName === 'test-players-table' && command.constructor.name === 'UpdateCommand');
      const savedPlayerIds = playerUpdateCommands.map((command) => command.input.Key.playerId).sort();
      expect(savedPlayerIds).toEqual(['ai-koyabu', 'ai-nash']);
    } finally {
      randomSpy.mockRestore();
    }
  });

  describe('reportClientError', () => {
    let consoleErrorSpy;

    beforeEach(() => {
      consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
      consoleErrorSpy.mockRestore();
    });

    it('logs the error payload and returns success when message is provided', async () => {
      const response = await reportClientError({
        body: JSON.stringify({
          message: 'テスト用の例外',
          stack: 'Error: テスト用の例外\n  at Component',
          componentStack: 'at Component',
          url: 'https://example.com/',
        }),
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body)).toEqual({ message: 'Error reported successfully' });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[ClientError]',
        expect.objectContaining({ message: 'テスト用の例外' }),
      );
    });

    it('returns 400 when message is missing', async () => {
      const response = await reportClientError({ body: JSON.stringify({ stack: 'no message' }) });

      expect(response.statusCode).toBe(400);
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });

    it('returns 400 when body is empty', async () => {
      const response = await reportClientError({});

      expect(response.statusCode).toBe(400);
    });

    it('returns 500 when body is not valid JSON', async () => {
      const response = await reportClientError({ body: '{invalid-json' });

      expect(response.statusCode).toBe(500);
    });
  });
});
