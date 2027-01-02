import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'module';
import Module from 'module';

// 接続元ごとの上限に達したとき、handler.jsが429を返し、
// 保存やログ出力をしないことを確かめる（issue #524）。
const requireFromHere = createRequire(import.meta.url);
const dynamoClientPath = requireFromHere.resolve('./dynamoClient.js');
const docSend = vi.fn(async () => ({}));
const fakeDynamoClientModule = new Module(dynamoClientPath);
fakeDynamoClientModule.exports = {
  docClient: { send: docSend },
  ddbClient: {
    send: vi.fn(async () => {
      throw Object.assign(new Error('conditional check failed'), { name: 'ConditionalCheckFailedException' });
    }),
  },
  MATCHES_TABLE: 'test-matches-table',
  PLAYERS_TABLE: 'test-players-table',
  COMMENTARY_RATE_LIMIT_TABLE: 'test-rate-limit-table',
};
Module._cache[dynamoClientPath] = fakeDynamoClientModule;
for (const name of [
  './handler.js',
  './rateLimit.js',
  './repository.js',
  './matchSimulation.js',
  './commentaryHandler.js',
  './matchPersistence.js',
]) {
  delete Module._cache[requireFromHere.resolve(name)];
}
const { saveMatch, reportClientError } = requireFromHere('./handler.js');

const requestContext = { identity: { sourceIp: '192.0.2.1' } };

beforeEach(() => {
  docSend.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('接続元ごとの上限に達した場合 (issue #524)', () => {
  it('saveMatchは429を返し、DynamoDBの読み書きをしない', async () => {
    const response = await saveMatch({
      requestContext,
      body: JSON.stringify({
        matchId: 'match-pvp-limit',
        player1Id: 'p1',
        player2Id: 'p2',
        winnerId: 'p1',
        scores: { p1: 10, p2: 5 },
        shocks: { p1: 0, p2: 1 },
        logs: [],
        mode: 'pvp',
      }),
    });

    expect(response.statusCode).toBe(429);
    expect(docSend).not.toHaveBeenCalled();
  });

  it('reportClientErrorは429を返し、ログへ出さない', async () => {
    const response = await reportClientError({ requestContext, body: JSON.stringify({ message: 'boom' }) });

    expect(response.statusCode).toBe(429);
    expect(console.error).not.toHaveBeenCalled();
  });
});
