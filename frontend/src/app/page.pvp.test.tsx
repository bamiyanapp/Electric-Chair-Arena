import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { HomeContent } from './page';
import { setupHomeTest, type FetchUrl, mockPush } from '@/test-utils/homeTestSetup';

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

describe('Home Component: PVP', () => {
  setupHomeTest();

  it('reveals the trap chair in PVP mode when the chooser picks safely, mirroring the human-vs-AI reveal', async () => {
    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人対人/ }));

    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);

    await waitFor(() => {
      expect(screen.getAllByText(/プレイヤー1が電流を仕掛ける番です。/)[0]).toBeDefined();
    });
    // P1が3番に仕掛ける
    fireEvent.click(screen.getAllByRole('button').filter(b => b.textContent?.includes('#3'))[0]);

    await waitFor(() => {
      expect(screen.getAllByText('準備完了 (画面を渡しました)')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('準備完了 (画面を渡しました)')[0]);

    await waitFor(() => {
      expect(screen.getAllByText('プレイヤー2の番です。座る椅子を選んでください。')[0]).toBeDefined();
    });
    // P2は安全な1番を選ぶ(3番の罠は踏まない)
    fireEvent.click(screen.getAllByRole('button').filter(b => b.textContent?.includes('#1'))[0]);

    await waitFor(() => {
      expect(screen.getAllByText('次のターンへ')[0]).toBeDefined();
    });

    // 答え合わせ画面で、P1が仕掛けた3番の椅子が⚡付きで明示されている
    const trapChairBtn = screen.getAllByRole('button').find(
      b => b.textContent?.includes('#3') && b.textContent?.includes('⚡')
    );
    expect(trapChairBtn).toBeDefined();

    fireEvent.click(screen.getAllByText('次のターンへ')[0]);

    // 次のターンに進むと、3番の椅子は通常表示に戻る (まだ選択可能なため)
    await waitFor(() => {
      const resetChairBtn = screen.getAllByRole('button').find(b => b.textContent?.includes('#3'));
      expect(resetChairBtn?.textContent?.includes('🪑')).toBe(true);
    });
  });

  it('can navigate to PVP_GAME, start a match and play a turn', async () => {
    render(<HomeContent />);
    const pvpBtn = screen.getByRole('button', { name: /人対人/ });
    fireEvent.click(pvpBtn);

    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });

    fireEvent.click(screen.getAllByText('対戦開始')[0]);

    await waitFor(() => {
      expect(screen.getAllByText('プレイヤー1が電流を仕掛ける番です。プレイヤー2は画面を見ないでください。')[0]).toBeDefined();
    });

    // P1 sets chair 1
    const chairBtns1 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#1'));
    fireEvent.click(chairBtns1[0]);

    await waitFor(() => {
      expect(screen.getAllByText('準備完了 (画面を渡しました)')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('準備完了 (画面を渡しました)')[0]);

    await waitFor(() => {
      expect(screen.getAllByText('プレイヤー2の番です。座る椅子を選んでください。')[0]).toBeDefined();
    });

    // P2 chooses chair 2
    const chairBtns2 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#2'));
    fireEvent.click(chairBtns2[0]);

    await waitFor(() => {
      expect(screen.getAllByText('次のターンへ')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('次のターンへ')[0]);

    await waitFor(() => {
      expect(screen.getAllByText('プレイヤー2が電流を仕掛ける番です。')[0]).toBeDefined();
    });

    // P2 sets chair 3
    const chairBtns3 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#3'));
    fireEvent.click(chairBtns3[0]);

    await waitFor(() => {
      expect(screen.getAllByText('準備完了 (画面を渡しました)')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('準備完了 (画面を渡しました)')[0]);

    await waitFor(() => {
      expect(screen.getAllByText('プレイヤー1の番です。座る椅子を選んでください。')[0]).toBeDefined();
    });

    // P1 chooses chair 3 (Shocked)
    const chairBtns4 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#3'));
    fireEvent.click(chairBtns4[0]);

    await waitFor(() => {
      expect(screen.getAllByText('次のターンへ')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('次のターンへ')[0]);

    await waitFor(() => {
      expect(screen.getAllByText('プレイヤー1が電流を仕掛ける番です。')[0]).toBeDefined();
    });
  });

  it('PVP game ends correctly when winning condition is met (3 shocks)', async () => {
    global.fetch = vi.fn((url: FetchUrl) => {
      const urlStr = url.toString();
      if (urlStr.includes('ai-move')) {
        // For PVP mode, return the last remaining chair to ensure shock
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ chosenChair: 5, setChairs: [5] })
        } as Response);
      }
      if (urlStr.includes('save-match')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response);
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response);
    });

    render(<HomeContent />);
    const pvpBtn = screen.getByRole('button', { name: /人対人/ });
    fireEvent.click(pvpBtn);

    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });

    fireEvent.click(screen.getAllByText('対戦開始')[0]);

    // Turn 1: P1 sets chair 3, P2 chooses chair 3 (Shocked) - P2 gets 1 shock
    await waitFor(() => {
      expect(screen.getAllByText(/プレイヤー1が電流を仕掛ける番です。/)[0]).toBeDefined();
    });

    const chairBtns1 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#3'));
    fireEvent.click(chairBtns1[0]);

    await waitFor(() => {
      expect(screen.getAllByText('準備完了 (画面を渡しました)')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('準備完了 (画面を渡しました)')[0]);

    await waitFor(() => {
      expect(screen.getAllByText('プレイヤー2の番です。座る椅子を選んでください。')[0]).toBeDefined();
    });

    const chairBtns2 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#3'));
    fireEvent.click(chairBtns2[0]);

    await waitFor(() => {
      expect(screen.getAllByText('次のターンへ')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('次のターンへ')[0]);

    // Turn 2: P2 sets chair 2, P1 chooses chair 2 (Shocked) - P1 gets 1 shock
    await waitFor(() => {
      expect(screen.getAllByText('プレイヤー2が電流を仕掛ける番です。')[0]).toBeDefined();
    });

    const chairBtns3 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#2'));
    fireEvent.click(chairBtns3[0]);

    await waitFor(() => {
      expect(screen.getAllByText('準備完了 (画面を渡しました)')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('準備完了 (画面を渡しました)')[0]);

    await waitFor(() => {
      expect(screen.getAllByText('プレイヤー1の番です。座る椅子を選んでください。')[0]).toBeDefined();
    });

    const chairBtns4 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#2'));
    fireEvent.click(chairBtns4[0]);

    await waitFor(() => {
      expect(screen.getAllByText('次のターンへ')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('次のターンへ')[0]);

    // Turn 3: P1 sets chair 5, P2 chooses chair 5 (Shocked) - P2 gets 2 shocks and loses (MAX_SHOCKS = 2)
    await waitFor(() => {
      expect(screen.getAllByText('プレイヤー1が電流を仕掛ける番です。')[0]).toBeDefined();
    });

    const chairBtns5 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#5'));
    fireEvent.click(chairBtns5[0]);

    await waitFor(() => {
      expect(screen.getAllByText('準備完了 (画面を渡しました)')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('準備完了 (画面を渡しました)')[0]);

    await waitFor(() => {
      expect(screen.getAllByText('プレイヤー2の番です。座る椅子を選んでください。')[0]).toBeDefined();
    });

    const chairBtns6 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#5'));
    fireEvent.click(chairBtns6[0]);

    // Game should end here (P2 has 2 shocks = MAX_SHOCKS)
    await waitFor(() => {
      expect(screen.getAllByText('最終結果を見る')[0]).toBeDefined();
    });

    // Click to see final result
    fireEvent.click(screen.getAllByText('最終結果を見る')[0]);

    // Should show WINNER screen in PVP_GAME view
    await waitFor(() => {
      expect(screen.getAllByText('WINNER')[0]).toBeDefined();
      expect(screen.getAllByText('プレイヤー1')[0]).toBeDefined();
    });
    
    // Verify we're still in PVP_GAME view (not RESULT view)
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('view=PVP_GAME'), { scroll: false });

    // 保存された試合記録に明示的なmodeが付与され、matchIdの文字列prefixに
    // 頼らずモードを復元できること
    const savedMatchesCall = (window.localStorage.setItem as ReturnType<typeof vi.fn>).mock.calls
      .find(([key]) => key === 'electric_chair_matches');
    expect(savedMatchesCall).toBeDefined();
    expect(JSON.parse(savedMatchesCall![1])[0].mode).toBe('pvp');
  });
});
