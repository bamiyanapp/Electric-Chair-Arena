import { test, expect } from './fixtures.js';
import { captureScreenshot } from './screenshot.js';

// PvPと試合復帰のE2E（issue #534）。APIは呼ばれない（PvPはローカル完結）ため、
// バックエンドのモックは不要である。
test.describe('PvP・試合復帰', () => {
  test('PvPで仕掛け→交代確認→椅子選択→結果表示までの1ターンを進められる', async ({ page }, testInfo) => {
    await page.goto('./');

    await page.getByRole('button', { name: /人対人 \(ローカル\)/ }).click();
    await expect(page.getByRole('heading', { name: '人対人 (ローカル対戦) モード' })).toBeVisible();
    await page.getByRole('button', { name: '対戦開始' }).click();

    // プレイヤー1が電流を仕掛ける椅子を選ぶ
    await page.getByRole('button', { name: '椅子1番' }).click();

    // 交代確認を挟んで、プレイヤー2が座る椅子を選ぶ
    await page.getByRole('button', { name: /準備完了/ }).click();
    await page.getByRole('button', { name: '椅子2番' }).click();

    await expect(page.getByRole('button', { name: /次のターンへ|最終結果を見る/ })).toBeVisible();
    await captureScreenshot(page, 'pvp-turn-result', { caption: 'PvPの1ターン結果', testInfo });
  });

  test('対戦中にリロードすると復帰確認が出て、再開で盤面が戻る', async ({ page }, testInfo) => {
    await page.goto('./');

    await page.getByRole('button', { name: /人対人 \(ローカル\)/ }).click();
    await page.getByRole('button', { name: '対戦開始' }).click();
    await expect(page.getByRole('button', { name: '椅子1番' })).toBeVisible();

    await page.reload();

    const dialog = page.getByRole('dialog', { name: '前回の試合を再開しますか？' });
    await expect(dialog).toBeVisible();
    await captureScreenshot(page, 'resume-confirm', { caption: '試合の復帰確認', testInfo });

    await page.getByRole('button', { name: '再開する' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^椅子\d+番$/ }).first()).toBeVisible();
  });
});
