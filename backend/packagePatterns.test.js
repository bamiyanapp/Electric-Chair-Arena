import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

// Lambdaのzipへテストファイル等が混入しないよう、serverless.ymlの
// package.patternsが除外指定を保っていることを検証する（issue #533）。
// 実際にzipへ含まれないことは `npx serverless package` の生成物でも確認する。
const yml = readFileSync(new URL('./serverless.yml', import.meta.url), 'utf-8');

describe('serverless.yml package.patterns', () => {
  it.each([
    "'!node_modules/**'",
    "'!**/*.test.js'",
    "'!coverage/**'",
    "'!benchmark.js'",
    "'!seed.js'",
    "'!eslint.config.mjs'",
    "'!vitest.config.js'",
  ])('excludes %s from the deployment package', (pattern) => {
    expect(yml).toContain(`- ${pattern}`);
  });

  it('does not exclude runtime files', () => {
    for (const file of [
      'handler.js',
      'opsAlertLambda.js',
      'rules.js',
      'nash.js',
      'dynamoClient.js',
      'seedData.js',
      'clientErrorReporting.js',
      'opsAlertNotifier.js',
      'matchReplay.js',
      'rateLimit.js',
      'dailyRateLimit.js',
      'matchValidation.js',
      'geminiCommentary.js',
      'http.js',
      'aiStrategy.js',
      'repository.js',
      'matchSimulation.js',
      'commentaryHandler.js',
      'matchPersistence.js',
    ]) {
      expect(yml).not.toContain(`'!${file}'`);
    }
  });
});

describe('backend runtime dependencies (issue #546)', () => {
  it('only depends on packages provided by the Lambda runtime', () => {
    const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));
    // @aws-sdk/*はLambdaランタイムが提供する。それ以外の依存を追加する
    // 場合は、デプロイzipへの同梱方法（package.patternsの見直し）を
    // 先に用意すること。npm workspacesの巻き上げでzipから漏れた
    // @google/genaiの再発防止である。
    for (const name of Object.keys(pkg.dependencies || {})) {
      expect(name.startsWith('@aws-sdk/')).toBe(true);
    }
  });
});
