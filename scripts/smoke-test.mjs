// デプロイ後スモークテスト（issue #516）。
//
// CD（cd.yml）の deploy-backend ジョブ末尾から呼ぶ想定のスクリプト。
// workflow への組み込み自体は workflow 変更のため別途行う。組み込み時は
// `npx serverless info --verbose` の ServiceEndpoint を引数で渡すこと
// （URL のハードコードを増やさないため、本スクリプトは URL を持たない）。
//
// 対象は副作用の無い GET のみとする。POST（save-match・start-match 等）は
// レーティングを変動させるため呼ばない。
//
// 使い方:
//   node scripts/smoke-test.mjs <ServiceEndpoint> [--retries N] [--retry-delay-ms N]
//   node scripts/smoke-test.mjs --frontend-url <GitHub Pages URL>
//
// 終了コード: 成功 0 / 失敗 1 / 引数不正 2。

const DEFAULT_RETRIES = 5;
const DEFAULT_RETRY_DELAY_MS = 5000;
const REQUEST_TIMEOUT_MS = 10000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 末尾スラッシュの有無で二重スラッシュにならないよう正規化する。
export function joinUrl(baseUrl, path) {
  return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

// GET /get-players の応答が「HTTP 200 かつ players が1件以上」かを判定する。
// 502（Lambda 起動失敗）や空配列（シード未投入・テーブル不整合）を
// デプロイ成功と誤認しないための条件（issue #516 の完了条件）。
export function evaluateGetPlayersResponse(status, bodyText) {
  if (status !== 200) {
    return { ok: false, reason: `HTTP ${status}` };
  }
  let parsed;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return { ok: false, reason: 'レスポンスがJSONではない' };
  }
  if (!Array.isArray(parsed.players) || parsed.players.length === 0) {
    return { ok: false, reason: 'playersが空、または配列ではない' };
  }
  return { ok: true, reason: `players ${parsed.players.length}件` };
}

async function fetchOnce(url, fetchImpl) {
  const response = await fetchImpl(url, {
    method: 'GET',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  return { status: response.status, bodyText: await response.text() };
}

// デプロイ直後の反映遅延を考慮し、失敗時は間隔を空けて再試行する。
// fetchImpl / sleepImpl はテスト用の差し替え口。
export async function runSmokeTest({
  baseUrl,
  frontendUrl = null,
  retries = DEFAULT_RETRIES,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
  fetchImpl = fetch,
  sleepImpl = sleep,
  log = console.log,
}) {
  const checks = [];
  if (baseUrl) {
    checks.push({
      name: 'GET /get-players',
      url: joinUrl(baseUrl, '/get-players'),
      evaluate: evaluateGetPlayersResponse,
    });
  }
  if (frontendUrl) {
    checks.push({
      name: 'GET フロントエンド',
      url: frontendUrl,
      evaluate: (status) =>
        status === 200
          ? { ok: true, reason: 'HTTP 200' }
          : { ok: false, reason: `HTTP ${status}` },
    });
  }
  if (checks.length === 0) {
    return { ok: false, reason: '対象URLが指定されていない' };
  }

  for (const check of checks) {
    let lastReason = '未実行';
    let passed = false;
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const { status, bodyText } = await fetchOnce(check.url, fetchImpl);
        const result = check.evaluate(status, bodyText);
        lastReason = result.reason;
        if (result.ok) {
          log(`[smoke] ${check.name}: OK (${result.reason}, 試行${attempt}回目)`);
          passed = true;
          break;
        }
      } catch (error) {
        lastReason = `通信エラー: ${error.message}`;
      }
      log(`[smoke] ${check.name}: NG (${lastReason}, 試行${attempt}/${retries}回目)`);
      if (attempt < retries) {
        await sleepImpl(retryDelayMs);
      }
    }
    if (!passed) {
      return { ok: false, reason: `${check.name} が ${retries} 回とも失敗: ${lastReason}` };
    }
  }
  return { ok: true, reason: '全チェック成功' };
}

export function parseArgs(argv) {
  const options = { baseUrl: null, frontendUrl: null, retries: DEFAULT_RETRIES, retryDelayMs: DEFAULT_RETRY_DELAY_MS };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--frontend-url' || arg === '--retries' || arg === '--retry-delay-ms') {
      // 値が無いまま次のオプションや終端が来たら、URL未指定やNaNとして
      // 曖昧に扱わず、どのオプションに値が無いかを明示する。
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) {
        return { error: `${arg} の値が指定されていない` };
      }
      i++;
      if (arg === '--frontend-url') {
        options.frontendUrl = value;
      } else if (arg === '--retries') {
        options.retries = Number(value);
      } else {
        options.retryDelayMs = Number(value);
      }
    } else if (arg.startsWith('--')) {
      return { error: `不明なオプション: ${arg}` };
    } else if (options.baseUrl === null) {
      options.baseUrl = arg;
    } else {
      return { error: `引数が多すぎる: ${arg}` };
    }
  }
  if (!options.baseUrl && !options.frontendUrl) {
    return { error: 'ServiceEndpoint または --frontend-url の指定が必要' };
  }
  // --retriesは試行回数のため1以上、--retry-delay-msは待たない指定として
  // 0も許容する。許容範囲とエラーメッセージを一致させる。
  if (!Number.isInteger(options.retries) || options.retries < 1) {
    return { error: '--retries は正の整数で指定すること' };
  }
  if (!Number.isInteger(options.retryDelayMs) || options.retryDelayMs < 0) {
    return { error: '--retry-delay-ms は0以上の整数で指定すること' };
  }
  for (const url of [options.baseUrl, options.frontendUrl]) {
    if (url !== null && !/^https?:\/\//.test(url)) {
      return { error: `URLは http(s):// で始まること: ${url}` };
    }
  }
  return { options };
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const { options, error } = parseArgs(process.argv.slice(2));
  if (error) {
    console.error(`[smoke] ${error}`);
    console.error('使い方: node scripts/smoke-test.mjs <ServiceEndpoint> [--frontend-url <URL>] [--retries N] [--retry-delay-ms N]');
    process.exit(2);
  }
  const result = await runSmokeTest(options);
  if (!result.ok) {
    console.error(`[smoke] 失敗: ${result.reason}`);
    process.exit(1);
  }
  console.log(`[smoke] 成功: ${result.reason}`);
}
