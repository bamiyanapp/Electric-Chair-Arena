import { test, expect } from './fixtures.js';
import { captureScreenshot } from './screenshot.js';

test.describe('ロビー画面', () => {
  test('タイトルとモード選択ボタンが表示される', async ({ page }, testInfo) => {
    await page.goto('./');

    await expect(page.getByRole('heading', { name: 'Electric Chair Arena' })).toBeVisible();
    await expect(page.getByRole('button', { name: /人間対AI/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /人対人 \(ローカル\)/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'ランキング' })).toBeVisible();
    await expect(page.getByRole('button', { name: '過去のスコアボード一覧' })).toBeVisible();

    await captureScreenshot(page, 'lobby', { caption: 'ロビー画面', testInfo });
  });

  test('バックエンド未接続時は参考データである旨の案内が表示される', async ({ page }, testInfo) => {
    await page.goto('./');

    await expect(page.getByRole('status')).toContainText('参考データを表示しています');
    await captureScreenshot(page, 'lobby-backend-unavailable', { caption: 'ロビー画面（バックエンド未接続）', testInfo });
  });

  test('ルール説明モーダルの開閉ができる', async ({ page }, testInfo) => {
    await page.goto('./');

    await page.getByRole('button', { name: /ルール説明/ }).click();
    await expect(page.getByRole('dialog', { name: 'ルール説明' })).toBeVisible();
    await expect(page.getByText(GAME_RULE_TEXT)).toBeVisible();
    await captureScreenshot(page, 'rules-modal', { caption: 'ルール説明モーダル', testInfo });

    await page.getByRole('button', { name: '閉じる' }).first().click();
    await expect(page.getByText(GAME_RULE_TEXT)).toHaveCount(0);
  });

  test('ルール説明モーダルをEscで閉じると、開いたボタンへフォーカスが戻る', async ({ page }) => {
    await page.goto('./');

    const openButton = page.getByRole('button', { name: /ルール説明/ });
    const dialog = page.getByRole('dialog', { name: 'ルール説明' });
    await openButton.click();
    await expect(dialog).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(openButton).toBeFocused();
  });
});

const GAME_RULE_TEXT = /脚の椅子が円形に並んでいます/;
