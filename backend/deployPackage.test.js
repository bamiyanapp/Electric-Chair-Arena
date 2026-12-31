import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

// `serverless package`で実際にzipを生成し、展開した状態で全ハンドラを
// 読み込めることと、実行に不要なファイルが入らないことを検証する（issue #533）。
// zipからファイルが抜けていてもserverless packageは成功するため、
// 設定の文字列だけを見るpackagePatterns.test.jsでは検知できない（#515の再発防止）。
// 検証の本体は、dev-standardsの共通スクリプトを使う。
const require = createRequire(import.meta.url);
const backendDir = path.dirname(fileURLToPath(import.meta.url));
const serverlessBin = path.join(path.dirname(require.resolve('osls/package.json')), 'bin/serverless.js');
const verifyScript = path.join(backendDir, '../dev-standards/scripts/verify-lambda-package.js');
const awsSdkDir = path.resolve(path.dirname(require.resolve('@aws-sdk/client-dynamodb/package.json')), '..');

const FORBIDDEN_FILES = [
  '*.test.js',
  'coverage/**',
  'benchmark.js',
  'seed.js',
  'eslint.config.mjs',
  'vitest.config.js',
];
const TIMEOUT_MS = 120_000;

const runNode = (args, env = {}) => {
  const result = spawnSync(process.execPath, args, {
    cwd: backendDir,
    encoding: 'utf-8',
    env: { ...process.env, ...env },
    timeout: TIMEOUT_MS,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
};

describe('デプロイ用zip', () => {
  let workDir;
  let packaged;

  beforeAll(() => {
    workDir = mkdtempSync(path.join(tmpdir(), 'deploy-package-'));
    packaged = runNode([serverlessBin, 'package', '--package', path.join(workDir, 'package')]);
  }, TIMEOUT_MS);

  afterAll(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it('展開した状態で全ハンドラを読み込め、不要なファイルを含まない', () => {
    expect(packaged.status, packaged.output).toBe(0);

    // Lambdaランタイムが提供する@aws-sdk/*だけを解決できるようにする。
    // node_modules全体を見せると、それ以外の依存の同梱漏れ（#546）を見逃す。
    const runtimeModules = path.join(workDir, 'runtime-modules');
    mkdirSync(runtimeModules);
    symlinkSync(awsSdkDir, path.join(runtimeModules, '@aws-sdk'));

    const verified = runNode(
      [
        verifyScript,
        '--zip', path.join(workDir, 'package/electric-chair-arena-backend.zip'),
        '--service-file', 'serverless.yml',
        ...FORBIDDEN_FILES.flatMap((glob) => ['--forbid', glob]),
      ],
      { NODE_PATH: runtimeModules },
    );
    expect(verified.status, verified.output).toBe(0);
  }, TIMEOUT_MS);
});
