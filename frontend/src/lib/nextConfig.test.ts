import { describe, it, expect, vi, afterEach } from 'vitest';
import packageJson from '../../package.json';

// next.config.mjs は環境変数で basePath（GitHub Pages配信時の
// リポジトリ名配下）と、クライアントへ渡すバージョン・ビルド時刻を
// 決める。ここがずれると配信先で静的アセットが404になるため、
// ローカルとGitHub Actionsの両方の導出を固定する（#589）。
// 設定はモジュール読み込み時に決まるため、テストごとに読み込み直す。
async function loadNextConfig() {
  vi.resetModules();
  const mod = await import('../../next.config.mjs');
  return mod.default;
}

describe('next.config.mjs（basePathと環境変数の導出）', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('ローカルではbasePath・assetPrefixが空で、静的書き出しとtrailingSlashが有効', async () => {
    vi.stubEnv('GITHUB_ACTIONS', '');
    vi.stubEnv('GITHUB_REPOSITORY', '');

    const config = await loadNextConfig();

    expect(config.basePath).toBe('');
    expect(config.assetPrefix).toBe('');
    expect(config.output).toBe('export');
    expect(config.trailingSlash).toBe(true);
    expect(config.images?.unoptimized).toBe(true);
    expect(config.env?.NEXT_PUBLIC_BASE_PATH).toBe('');
  });

  it('GitHub ActionsではGITHUB_REPOSITORYのリポジトリ名配下をbasePathにする', async () => {
    vi.stubEnv('GITHUB_ACTIONS', 'true');
    vi.stubEnv('GITHUB_REPOSITORY', 'bamiyanapp/Electric-Chair-Arena');

    const config = await loadNextConfig();

    expect(config.basePath).toBe('/Electric-Chair-Arena');
    expect(config.assetPrefix).toBe('/Electric-Chair-Arena/');
    expect(config.env?.NEXT_PUBLIC_BASE_PATH).toBe('/Electric-Chair-Arena');
  });

  it('クライアントへ渡すバージョンはpackage.jsonと一致し、ビルド時刻は日時として読める', async () => {
    vi.stubEnv('GITHUB_ACTIONS', '');

    const config = await loadNextConfig();

    expect(config.env?.NEXT_PUBLIC_APP_VERSION).toBe(packageJson.version);
    expect(Number.isNaN(Date.parse(config.env?.NEXT_PUBLIC_APP_BUILD_TIME ?? ''))).toBe(false);
  });
});
