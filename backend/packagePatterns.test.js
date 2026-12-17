import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

// Lambdaのzipへテストファイル等が混入しないよう、serverless.ymlの
// package.patternsが除外指定を保っていることを検証する（issue #533）。
// 実際にzipへ含まれないことは `npx serverless package` の生成物でも確認する。
const yml = readFileSync(new URL('./serverless.yml', import.meta.url), 'utf-8');

describe('serverless.yml package.patterns', () => {
  it.each([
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
    ]) {
      expect(yml).not.toContain(`'!${file}'`);
    }
  });
});
