import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'module';
import Module from 'module';

// rateLimit.jsがCJSのrequireで読むdynamoClient.jsは、
// commentary.test.jsと同様にrequireキャッシュへモックを差し込む。
const requireFromHere = createRequire(import.meta.url);
const dynamoClientPath = requireFromHere.resolve('./dynamoClient.js');
let send = vi.fn(async () => ({}));
const fakeDynamoClientModule = new Module(dynamoClientPath);
fakeDynamoClientModule.exports = {
  ddbClient: { send: (command) => send(command) },
  COMMENTARY_RATE_LIMIT_TABLE: 'test-rate-limit-table',
};
Module._cache[dynamoClientPath] = fakeDynamoClientModule;
delete Module._cache[requireFromHere.resolve('./rateLimit.js')];
const {
  isWithinCommentaryLimit,
  isWithinSaveMatchLimit,
  isWithinClientErrorLimit,
  tooManyRequestsResponse,
} = requireFromHere('./rateLimit.js');

const ENV_NAMES = ['COMMENTARY_DAILY_LIMIT', 'SAVE_MATCH_DAILY_LIMIT_PER_IP', 'CLIENT_ERROR_DAILY_LIMIT_PER_IP'];
const eventFrom = (sourceIp) => ({ requestContext: { identity: { sourceIp } } });
const sentInput = (index = 0) => send.mock.calls[index][0].input;
const limitExceeded = async () => {
  throw Object.assign(new Error('conditional check failed'), { name: 'ConditionalCheckFailedException' });
};
const unavailable = async () => {
  throw new Error('DynamoDB unavailable');
};

beforeEach(() => {
  send = vi.fn(async () => ({}));
});

afterEach(() => {
  for (const name of ENV_NAMES) delete process.env[name];
  vi.restoreAllMocks();
});

describe('実況の日次上限 (issue #524)', () => {
  it('アプリ全体の1つのカウンタを、上限200回で進める', async () => {
    await expect(isWithinCommentaryLimit()).resolves.toBe(true);

    expect(sentInput().TableName).toBe('test-rate-limit-table');
    expect(sentInput().Key.key.S).toMatch(/^commentary#global#\d{4}-\d{2}-\d{2}$/);
    expect(sentInput().ExpressionAttributeValues[':limit']).toEqual({ N: '200' });
  });

  it('上限に達したらfalseを返す', async () => {
    send = vi.fn(limitExceeded);
    await expect(isWithinCommentaryLimit()).resolves.toBe(false);
  });

  it('カウンタ更新の失敗は例外にする（Geminiを呼ばせない）', async () => {
    send = vi.fn(unavailable);
    await expect(isWithinCommentaryLimit()).rejects.toThrow('DynamoDB unavailable');
  });
});

describe.each([
  ['試合の保存', isWithinSaveMatchLimit, 'save-match', 'SAVE_MATCH_DAILY_LIMIT_PER_IP', '50'],
  ['エラー報告', isWithinClientErrorLimit, 'report-client-error', 'CLIENT_ERROR_DAILY_LIMIT_PER_IP', '20'],
])('%sの接続元ごとの日次上限 (issue #524)', (_label, isWithinLimit, name, envName, defaultLimit) => {
  it('接続元ごとに別のカウンタを、既定の上限で進める', async () => {
    await expect(isWithinLimit(eventFrom('192.0.2.1'))).resolves.toBe(true);
    await isWithinLimit(eventFrom('192.0.2.2'));

    expect(sentInput(0).Key.key.S).toMatch(new RegExp(`^${name}#192\\.0\\.2\\.1#\\d{4}-\\d{2}-\\d{2}$`));
    expect(sentInput(1).Key.key.S).toContain(`${name}#192.0.2.2#`);
    expect(sentInput(0).ExpressionAttributeValues[':limit']).toEqual({ N: defaultLimit });
  });

  it('環境変数で上限を変えられ、不正な値は既定値にする', async () => {
    process.env[envName] = '7';
    await isWithinLimit(eventFrom('192.0.2.1'));
    process.env[envName] = '0';
    await isWithinLimit(eventFrom('192.0.2.1'));

    expect(sentInput(0).ExpressionAttributeValues[':limit']).toEqual({ N: '7' });
    expect(sentInput(1).ExpressionAttributeValues[':limit']).toEqual({ N: defaultLimit });
  });

  it('上限に達したらfalseを返す', async () => {
    send = vi.fn(limitExceeded);
    await expect(isWithinLimit(eventFrom('192.0.2.1'))).resolves.toBe(false);
  });

  it('カウンタ更新の失敗は通し、[OpsError]を記録する', async () => {
    send = vi.fn(unavailable);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(isWithinLimit(eventFrom('192.0.2.1'))).resolves.toBe(true);
    expect(errorSpy).toHaveBeenCalledWith('[OpsError]', expect.stringContaining('DynamoDB unavailable'));
  });
});

describe('tooManyRequestsResponse', () => {
  it('CORSヘッダー付きの429を返す', () => {
    const response = tooManyRequestsResponse({ headers: { origin: 'http://localhost:3000' } });

    expect(response.statusCode).toBe(429);
    expect(response.headers['Access-Control-Allow-Origin']).toBe('http://localhost:3000');
    expect(JSON.parse(response.body).error).toBe('Daily request limit exceeded');
  });
});
