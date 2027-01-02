import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'module';
import Module from 'module';

// 実況ハンドラのうち、commentary.test.js（Gemini呼び出し側）で
// 触れていない分岐を固定する（#589の品質強化）:
// GEMINI_API未設定時のモック実況3種と、不正JSON時の500応答。
// DynamoDBへは触れないため、読み込み前にモックを差し込む。
const requireFromHere = createRequire(import.meta.url);
const dynamoClientPath = requireFromHere.resolve('./dynamoClient.js');
const fakeDynamoClientModule = new Module(dynamoClientPath);
fakeDynamoClientModule.exports = {
  ddbClient: { send: vi.fn(async () => ({})) },
  docClient: { send: vi.fn(async () => ({})) },
  COMMENTARY_RATE_LIMIT_TABLE: 'test-rate-limit-table',
};
Module._cache[dynamoClientPath] = fakeDynamoClientModule;
delete Module._cache[requireFromHere.resolve('./commentaryHandler.js')];
delete Module._cache[requireFromHere.resolve('./rateLimit.js')];
const { generateCommentary } = requireFromHere('./commentaryHandler.js');

const originalEnv = process.env.GEMINI_API;

beforeEach(() => {
  delete process.env.GEMINI_API;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  if (originalEnv === undefined) delete process.env.GEMINI_API;
  else process.env.GEMINI_API = originalEnv;
  vi.restoreAllMocks();
});

describe('generateCommentary without GEMINI_API (#589)', () => {
  it('感電したアクションでは感電のモック実況を返す', async () => {
    const res = await generateCommentary({
      body: JSON.stringify({ gameState: {}, action: { isShocked: true, chosenChair: 3 } }),
    });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).commentary).toContain('ビリビリ');
  });

  it('セーフな椅子選択では椅子番号入りのモック実況を返す', async () => {
    const res = await generateCommentary({
      body: JSON.stringify({ gameState: {}, action: { chosenChair: 7 } }),
    });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).commentary).toContain('7番の椅子');
  });

  it('アクションなし・ボディなしでは汎用のモック実況を返す', async () => {
    const res = await generateCommentary({});
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).commentary).toContain('熱い戦い');
  });

  it('不正なJSONボディは500を返す', async () => {
    const res = await generateCommentary({ body: '{not json' });
    expect(res.statusCode).toBe(500);
  });
});
