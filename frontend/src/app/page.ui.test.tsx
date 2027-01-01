import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { HomeContent } from './page';
import { setupHomeTest, type FetchUrl } from '@/test-utils/homeTestSetup';

vi.mock('next/navigation', () => ({
  useRouter: vi.fn(),
  useSearchParams: vi.fn(),
  usePathname: vi.fn(),
}));

vi.mock('@/constants/rules', () => ({
  GAME_RULES: {
    TOTAL_CHAIRS: 5,
    WINNING_SCORE: 10,
    MAX_SHOCKS: 2,
    MIN_CHAIRS_TO_END: 1,
  }
}));

describe('Home Component: 表示と設定', () => {
  setupHomeTest();

  it('shows the AI reasoning bubble after a turn resolves when the API provides one', async () => {
    global.fetch = vi.fn((url: FetchUrl) => {
      const urlStr = url.toString();
      if (urlStr.includes('ai-move')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ chosenChair: 1, setChairs: [2], reasoning: 'ここは絶対安全なはず。' })
        } as Response);
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response);
    });

    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);
    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
    });

    const chairBtns = screen.getAllByRole('button').filter(b => b.textContent?.includes('#2'));
    fireEvent.click(chairBtns[0]);

    await waitFor(() => {
      expect(screen.getAllByText(/ここは絶対安全なはず。/)[0]).toBeDefined();
    });
  });

  it('does not show a reasoning bubble when the AI move API omits one (e.g. offline fallback)', async () => {
    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);
    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
    });

    const chairBtns = screen.getAllByRole('button').filter(b => b.textContent?.includes('#2'));
    fireEvent.click(chairBtns[0]);

    await waitFor(() => {
      expect(screen.getAllByText('次のターンへ')[0]).toBeDefined();
    });
    expect(screen.queryByText(/🗯️/)).toBeNull();
  });

  it('opens and closes the rules modal from the lobby', async () => {
    render(<HomeContent />);

    const openButton = screen.getByRole('button', { name: '📖 ルール説明' });
    openButton.focus();
    fireEvent.click(openButton);
    const dialog = await screen.findByRole('dialog', { name: 'ルール説明' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByText(/先に10点を取ったプレイヤーの勝利です/)).toBeDefined();
    // 開いた時にダイアログ内へフォーカスが移る（issue #531）
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.click(screen.getAllByRole('button', { name: '閉じる' })[0]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    // 閉じた後は開いたボタンへフォーカスが戻る
    expect(document.activeElement).toBe(openButton);
  });

  it('closes the rules modal with the Escape key (issue #531)', async () => {
    render(<HomeContent />);

    const openButton = screen.getByRole('button', { name: '📖 ルール説明' });
    openButton.focus();
    fireEvent.click(openButton);
    const dialog = await screen.findByRole('dialog', { name: 'ルール説明' });
    expect(document.activeElement).not.toBe(openButton);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    // Escで閉じた後も、開いたボタンへフォーカスが戻る
    expect(document.activeElement).toBe(openButton);
  });

  it('shows an AI description in the lobby player list and the opponent select', async () => {
    render(<HomeContent />);

    await waitFor(() => {
      expect(screen.getByText('岡野陽一風AI')).toBeDefined();
    });
    expect(screen.getAllByText(/ギャンブラータイプ/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    expect(screen.getAllByText(/安全志向タイプ|心理戦タイプ|ギャンブラータイプ|完全ランダム|期待値計算|ナッシュ均衡/).length).toBeGreaterThan(0);
  });

  it('shows the winning-score/shock-limit summary and remaining points during a human-vs-AI match', async () => {
    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);

    await waitFor(() => {
      expect(screen.getAllByText(/10点先取 \/ 感電2回で敗北/)[0]).toBeDefined();
      expect(screen.getAllByText(/あなた: あと10点/)[0]).toBeDefined();
    });
  });

  it('toggles the sound mute setting, persists it to local storage, and stops playing sounds while muted', async () => {
    render(<HomeContent />);

    const muteButton = screen.getByRole('button', { name: '効果音をオフにする' });
    fireEvent.click(muteButton);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '効果音をオンにする' })).toBeDefined();
    });
    expect(window.localStorage.setItem).toHaveBeenCalledWith('electric_chair_muted', 'true');

    const audioCallsBefore = (window.Audio as unknown as ReturnType<typeof vi.fn>).mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);
    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByRole('button').filter(b => b.textContent?.includes('#1'))[0]);

    // ミュート中は新たにAudioが生成・再生されない
    expect((window.Audio as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(audioCallsBefore);

    // 再度クリックするとミュートが解除され、設定もfalseで保存される
    fireEvent.click(screen.getByRole('button', { name: '効果音をオンにする' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '効果音をオフにする' })).toBeDefined();
    });
    expect(window.localStorage.setItem).toHaveBeenCalledWith('electric_chair_muted', 'false');
  });

  it('restores a previously saved mute setting from local storage on mount', async () => {
    window.localStorage.setItem('electric_chair_muted', 'true');

    render(<HomeContent />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '効果音をオンにする' })).toBeDefined();
    });
  });

  it('traps Tab focus inside the rules modal (issue #531)', async () => {
    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: '📖 ルール説明' }));
    const dialog = await screen.findByRole('dialog', { name: 'ルール説明' });
    const buttons = Array.from(dialog.querySelectorAll('button'));
    const first = buttons[0];
    const last = buttons[buttons.length - 1];

    last.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    // Tab以外のキーではフォーカスを動かさない
    fireEvent.keyDown(dialog, { key: 'a' });
    expect(document.activeElement).toBe(last);
  });
});
