/* global window */
import { test, expect } from './fixtures.js';
import { captureScreenshot } from './screenshot.js';

// ランキング・過去のスコアボード一覧のE2E（issue #534）。
// E2E環境ではバックエンドAPIへ到達できないため、一覧はフォールバック
// （参考データ・ローカル保存分）で表示され、未接続の案内が出る（issue #521）。
test.describe('ランキング・過去のスコアボード一覧', () => {
  test('ランキング一覧と未接続の案内が表示される', async ({ page }, testInfo) => {
    await page.goto('./');

    await page.getByRole('button', { name: /^ランキング/ }).click();
    await expect(page.getByRole('heading', { name: 'リーダーボード' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText('参考データを表示しています');
    await expect(page.getByRole('table')).toBeVisible();
    await captureScreenshot(page, 'leaderboard', { caption: 'ランキング一覧', testInfo });
  });

  test('保存済みの試合が無い場合は空状態が表示される', async ({ page }, testInfo) => {
    await page.goto('./');

    await page.getByRole('button', { name: /過去のスコアボード一覧/ }).click();
    await expect(page.getByRole('heading', { name: '過去のスコアボード一覧' })).toBeVisible();
    await expect(page.getByText('まだ試合がありません。')).toBeVisible();
    await captureScreenshot(page, 'scoreboards-empty', { caption: '過去のスコアボード一覧（0件）', testInfo });
  });

  test('ローカル保存済みの試合が一覧に表示される', async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('electric_chair_matches', JSON.stringify([
        {
          matchId: 'match-e2e-saved',
          player1Id: 'human',
          player2Id: 'ai-okano',
          winnerId: 'human',
          ratingDiff: 16,
          createdAt: new Date().toISOString(),
          logs: [],
          mode: 'human',
        },
      ]));
    });
    await page.goto('./');

    await page.getByRole('button', { name: /過去のスコアボード一覧/ }).click();
    await expect(page.getByText(/match-e2e-saved/)).toBeVisible();
    await captureScreenshot(page, 'scoreboards-saved', { caption: '過去のスコアボード一覧（保存済み）', testInfo });
  });
});
