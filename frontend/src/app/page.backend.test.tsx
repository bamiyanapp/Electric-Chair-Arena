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

describe('Home Component: バックエンド未接続と過去の試合', () => {
  setupHomeTest();

  it('shows the backend-unavailable notice and an empty state instead of a fabricated match when the API fails (issue #521)', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

    render(<HomeContent />);
    // ロビーにも未接続の案内が出る（モックの戦績を参考データと分かる形にする）
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('サーバーに接続できないため、参考データを表示しています。');
    });

    fireEvent.click(screen.getByRole('button', { name: /過去のスコアボード一覧/ }));
    await waitFor(() => {
      expect(screen.getByText('まだ試合がありません。')).toBeDefined();
      expect(screen.getByRole('status')).toBeDefined();
    });
    // 架空の試合は表示されず、localStorageへも保存されない
    expect(screen.queryByText(/match-1718970000000/)).toBeNull();
    expect(window.localStorage.getItem('electric_chair_matches')).toBeNull();
  });

  it('excludes the legacy fabricated match stored in localStorage (issue #521)', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));
    window.localStorage.setItem('electric_chair_matches', JSON.stringify([
      {
        matchId: 'match-1718970000000',
        player1Id: 'ai-okano',
        player2Id: 'ai-junior',
        winnerId: 'ai-junior',
        ratingDiff: 16,
        createdAt: new Date().toISOString(),
        logs: [],
      },
    ]));

    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /過去のスコアボード一覧/ }));
    await waitFor(() => {
      expect(screen.getByText('まだ試合がありません。')).toBeDefined();
    });
    expect(screen.queryByText(/match-1718970000000/)).toBeNull();
  });

  it('does not show the backend-unavailable notice when the API succeeds (issue #521)', async () => {
    global.fetch = vi.fn((url: FetchUrl) => {
      const urlStr = url.toString();
      if (urlStr.includes('get-players')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            players: [
              { playerId: 'ai-okano', name: '岡野陽一風AI', type: 'personality', rating: 1550, winCount: 42, matchCount: 80 },
              { playerId: 'ai-koyabu', name: '小籔千豊風AI', type: 'personality', rating: 1600, winCount: 55, matchCount: 90 },
            ],
          }),
        } as Response);
      }
      if (urlStr.includes('get-leaderboard')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            leaderboard: [
              { playerId: 'ai-koyabu', name: '小籔千豊風AI', type: 'personality', rating: 1600, winCount: 55, matchCount: 90 },
            ],
          }),
        } as Response);
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response);
    });

    render(<HomeContent />);
    await waitFor(() => {
      expect(screen.getAllByText('岡野陽一風AI').length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole('status')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^ランキング/ }));
    await waitFor(() => {
      expect(screen.getByText('リーダーボード')).toBeDefined();
    });
    expect(screen.queryByRole('status')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'ロビーへ戻る' }));
    fireEvent.click(screen.getByRole('button', { name: /過去のスコアボード一覧/ }));
    await waitFor(() => {
      expect(screen.getByText('まだ試合がありません。')).toBeDefined();
    });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('keeps the notice on the lobby while mock players remain, even after another list API succeeds (issue #521)', async () => {
    global.fetch = vi.fn((url: FetchUrl) => {
      if (url.toString().includes('get-leaderboard')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            leaderboard: [
              { playerId: 'ai-real', name: '実データAI', type: 'personality', rating: 1700, winCount: 1, matchCount: 2 },
            ],
          }),
        } as Response);
      }
      return Promise.reject(new Error('Network error'));
    });

    render(<HomeContent />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /^ランキング/ }));
    await waitFor(() => {
      expect(screen.getByText('実データAI')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: 'ロビーへ戻る' }));
    await waitFor(() => {
      expect(screen.getByText('登録プレイヤー一覧')).toBeDefined();
    });
    expect(screen.getByRole('status').textContent).toContain('参考データを表示しています');
  });

  it('shows the notice on the leaderboard when the API fails (issue #521)', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /^ランキング/ }));
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('参考データを表示しています');
    });
  });

  it('loads matches from local storage if API fails', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));
    
    const customMatches = [
      {
        matchId: 'match-custom-123',
        player1Id: 'ai-okano',
        player2Id: 'ai-random',
        winnerId: 'ai-random',
        ratingDiff: 10,
        createdAt: new Date().toISOString(),
        logs: []
      }
    ];
    window.localStorage.setItem('electric_chair_matches', JSON.stringify(customMatches));

    render(<HomeContent />);
    const btn = screen.getByRole('button', { name: /過去のスコアボード一覧/ });
    fireEvent.click(btn);

    await waitFor(() => {
      expect(screen.getAllByText(/match-custom-123/).length).toBeGreaterThan(0);
    });
  });

  it('filters out a locally stored match record with an invalid mode value, but keeps a valid one', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

    const customMatches = [
      {
        matchId: 'match-with-bad-mode',
        player1Id: 'ai-okano',
        player2Id: 'ai-random',
        winnerId: 'ai-random',
        ratingDiff: 10,
        createdAt: new Date().toISOString(),
        logs: [],
        mode: 'not-a-real-mode'
      },
      {
        // matchIdのprefixだけを見ると'human'に見えるが、明示的なmode: 'pvp'を優先すべきレコード
        matchId: 'match-with-explicit-pvp-mode',
        player1Id: 'p1',
        player2Id: 'p2',
        winnerId: 'p1',
        ratingDiff: 0,
        createdAt: new Date().toISOString(),
        logs: [],
        mode: 'pvp'
      }
    ];
    window.localStorage.setItem('electric_chair_matches', JSON.stringify(customMatches));

    render(<HomeContent />);
    const btn = screen.getByRole('button', { name: /過去のスコアボード一覧/ });
    fireEvent.click(btn);

    await waitFor(() => {
      expect(screen.getAllByText(/match-with-explicit-pvp-mode/).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/match-with-bad-mode/)).toBeNull();
  });

  it('covers fallback in fetchAiMove', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));
    
    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));

    // GAME画面の「ロビーへ戻る」をクリックしてカバーする
    fireEvent.click(screen.getAllByText('ロビーへ戻る')[0]);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));

    // selectのonChangeをカバーする
    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'ai-random' } });
    
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);

    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
    });
    
    const chairBtns1 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#1'));
    fireEvent.click(chairBtns1[0]);

    await waitFor(() => {
      expect(screen.getAllByText(/次のターンへ|最終結果を見る/)[0]).toBeDefined();
    });
  });

  it('shows saved AI reasoning for each turn in the past scoreboards list', async () => {
    global.fetch = vi.fn((url: FetchUrl) => {
      const urlStr = url.toString();
      if (urlStr.includes('get-matches')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            matches: [{
              matchId: 'match-human-reasoning-1',
              player1Id: 'human',
              player2Id: 'ai-okano',
              winnerId: 'human',
              ratingDiff: 10,
              createdAt: new Date().toISOString(),
              logs: [
                { turn: 1, isHumanSetter: true, chosenChair: 1, isShocked: false, remainingChairs: [2, 3, 4, 5], scores: { p1: 0, p2: 1 }, shocks: { p1: 0, p2: 0 }, reasoning: '安全な椅子を選びました。' }
              ]
            }]
          })
        } as Response);
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response);
    });

    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /過去のスコアボード一覧/ }));

    await waitFor(() => {
      expect(screen.getByText(/安全な椅子を選びました。/)).toBeDefined();
    });
  });
});
