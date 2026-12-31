// scripts/smoke-test.mjs の単体テスト（issue #516）。
// ルートには vitest が無いため Node 標準のテストランナーで実行する:
//   node --test scripts/smoke-test.test.mjs
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { evaluateGetPlayersResponse, joinUrl, parseArgs, runSmokeTest } from './smoke-test.mjs';

describe('joinUrl', () => {
  it('末尾スラッシュの有無によらず二重スラッシュにしない', () => {
    assert.equal(joinUrl('https://example.com/dev', '/get-players'), 'https://example.com/dev/get-players');
    assert.equal(joinUrl('https://example.com/dev/', '/get-players'), 'https://example.com/dev/get-players');
    assert.equal(joinUrl('https://example.com/dev///', 'get-players'), 'https://example.com/dev/get-players');
  });
});

describe('evaluateGetPlayersResponse', () => {
  it('HTTP 200 かつ players が1件以上なら成功', () => {
    assert.equal(evaluateGetPlayersResponse(200, JSON.stringify({ players: [{ playerId: 'a' }] })).ok, true);
  });

  it('502 は失敗（Lambda 起動失敗を成功と誤認しない）', () => {
    assert.equal(evaluateGetPlayersResponse(502, '{"message":"Internal server error"}').ok, false);
  });

  it('players が空・欠落・JSON でない場合は失敗', () => {
    assert.equal(evaluateGetPlayersResponse(200, JSON.stringify({ players: [] })).ok, false);
    assert.equal(evaluateGetPlayersResponse(200, JSON.stringify({})).ok, false);
    assert.equal(evaluateGetPlayersResponse(200, '<html>error</html>').ok, false);
  });
});

describe('parseArgs', () => {
  it('ServiceEndpoint のみで既定値が入る', () => {
    const { options, error } = parseArgs(['https://example.com/dev']);
    assert.equal(error, undefined);
    assert.equal(options.baseUrl, 'https://example.com/dev');
    assert.equal(options.retries, 5);
  });

  it('URL 未指定・不正な retries・http(s) 以外はエラー', () => {
    assert.ok(parseArgs([]).error);
    assert.ok(parseArgs(['https://example.com', '--retries', '0']).error);
    assert.ok(parseArgs(['ftp://example.com']).error);
    assert.ok(parseArgs(['https://example.com', '--unknown']).error);
  });

  it('オプションの値が無い場合は、対象オプション名を示してエラーにする', () => {
    assert.match(parseArgs(['https://example.com', '--frontend-url']).error, /--frontend-url の値/);
    assert.match(parseArgs(['https://example.com', '--retries']).error, /--retries の値/);
    assert.match(
      parseArgs(['https://example.com', '--retry-delay-ms', '--retries', '3']).error,
      /--retry-delay-ms の値/
    );
  });

  it('retriesは1以上、retry-delay-msは0以上だけを許容する', () => {
    assert.match(parseArgs(['https://example.com', '--retries', 'abc']).error, /--retries は正の整数/);
    assert.match(parseArgs(['https://example.com', '--retries', '1.5']).error, /--retries は正の整数/);
    assert.match(
      parseArgs(['https://example.com', '--retry-delay-ms', '-1']).error,
      /--retry-delay-ms は0以上の整数/
    );
    const { options, error } = parseArgs([
      'https://example.com',
      '--retries',
      '1',
      '--retry-delay-ms',
      '0',
    ]);
    assert.equal(error, undefined);
    assert.equal(options.retries, 1);
    assert.equal(options.retryDelayMs, 0);
  });
});

describe('runSmokeTest', () => {
  const noSleep = async () => {};
  const silent = () => {};

  it('成功応答で ok を返す', async () => {
    const fetchImpl = async () => ({ status: 200, text: async () => JSON.stringify({ players: [{}] }) });
    const result = await runSmokeTest({ baseUrl: 'https://example.com/dev', fetchImpl, sleepImpl: noSleep, log: silent });
    assert.equal(result.ok, true);
  });

  it('失敗が続いた後に成功すればリトライで回復する', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls++;
      return calls < 3
        ? { status: 502, text: async () => '' }
        : { status: 200, text: async () => JSON.stringify({ players: [{}] }) };
    };
    const result = await runSmokeTest({ baseUrl: 'https://example.com/dev', retries: 5, fetchImpl, sleepImpl: noSleep, log: silent });
    assert.equal(result.ok, true);
    assert.equal(calls, 3);
  });

  it('リトライ上限まで失敗したら ok=false（CD を失敗させる）', async () => {
    const fetchImpl = async () => ({ status: 502, text: async () => '' });
    const result = await runSmokeTest({ baseUrl: 'https://example.com/dev', retries: 3, fetchImpl, sleepImpl: noSleep, log: silent });
    assert.equal(result.ok, false);
    assert.match(result.reason, /3 回とも失敗/);
  });

  it('通信エラーも失敗として数え、例外を投げない', async () => {
    const fetchImpl = async () => {
      throw new Error('ECONNREFUSED');
    };
    const result = await runSmokeTest({ baseUrl: 'https://example.com/dev', retries: 2, fetchImpl, sleepImpl: noSleep, log: silent });
    assert.equal(result.ok, false);
    assert.match(result.reason, /ECONNREFUSED/);
  });

  it('フロントエンドURLだけでも確認できる', async () => {
    const fetchImpl = async () => ({ status: 200, text: async () => '<html></html>' });
    const result = await runSmokeTest({ baseUrl: null, frontendUrl: 'https://example.com/', fetchImpl, sleepImpl: noSleep, log: silent });
    assert.equal(result.ok, true);
  });
});
