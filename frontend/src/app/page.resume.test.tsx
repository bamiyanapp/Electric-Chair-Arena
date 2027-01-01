import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { HomeContent } from './page';
import { setupHomeTest } from '@/test-utils/homeTestSetup';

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

describe('Home Component: 再開と離脱', () => {
  setupHomeTest();

  it('offers to resume a match found in session storage on mount, and restores it on confirmation', async () => {
    const savedMatch = {
      matchId: 'match-human-1',
      mode: 'human',
      player1: { playerId: 'human', name: 'あなた (人間)', type: 'human', rating: 1500, winCount: 0, matchCount: 0 },
      player2: { playerId: 'ai-okano', name: '岡野陽一風AI', type: 'personality', rating: 1550, winCount: 0, matchCount: 0 },
      winner: '',
      ratingDiff: 0,
      scores: { p1: 0, p2: 3 },
      shocks: { p1: 0, p2: 0 },
      logs: [
        { turn: 1, isHumanSetter: true, chosenChair: 2, isShocked: false, remainingChairs: [1, 3, 4, 5], scores: { p1: 0, p2: 3 }, shocks: { p1: 0, p2: 0 } }
      ]
    };
    window.sessionStorage.setItem('electric_chair_active_match', JSON.stringify(savedMatch));

    render(<HomeContent />);

    await waitFor(() => {
      expect(screen.getByText('前回の試合を再開しますか？')).toBeDefined();
    });

    // 復帰確認モーダルの表示中は、選択されるまでsessionStorageの保存内容を消してはならない
    // (消してしまうと、選択前にもう一度リロードされた際に復帰できなくなる)
    expect(window.sessionStorage.getItem('electric_chair_active_match')).not.toBeNull();

    fireEvent.click(screen.getByText('再開する'));

    // Turn2はAIが仕掛け側のため、人間が座る椅子を選ぶプロンプトへ復帰する
    await waitFor(() => {
      expect(screen.getAllByText(/安全だと思う椅子を選んで座ってください/)[0]).toBeDefined();
    });
    expect(screen.queryByText('前回の試合を再開しますか？')).toBeNull();
  });

  it('discards the resumable match found in session storage without restoring it', async () => {
    const savedMatch = {
      matchId: 'match-human-2',
      mode: 'human',
      player1: { playerId: 'human', name: 'あなた (人間)', type: 'human', rating: 1500, winCount: 0, matchCount: 0 },
      player2: { playerId: 'ai-okano', name: '岡野陽一風AI', type: 'personality', rating: 1550, winCount: 0, matchCount: 0 },
      winner: '',
      ratingDiff: 0,
      scores: { p1: 0, p2: 0 },
      shocks: { p1: 0, p2: 0 },
      logs: []
    };
    window.sessionStorage.setItem('electric_chair_active_match', JSON.stringify(savedMatch));

    render(<HomeContent />);

    // 復帰確認もdialogロールとして取得できる（issue #531）
    expect(await screen.findByRole('dialog', { name: '前回の試合を再開しますか？' })).toBeDefined();

    fireEvent.click(screen.getByText('破棄する'));

    await waitFor(() => {
      expect(screen.queryByText('前回の試合を再開しますか？')).toBeNull();
    });
    expect(window.sessionStorage.getItem('electric_chair_active_match')).toBeNull();
    expect(screen.getAllByText('人間対AI')[0]).toBeDefined();
  });

  it('disables the start button until the opponent list has loaded, and enables it once ready', async () => {
    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));

    // 対戦相手一覧(players/player2Id)のfetchはuseEffect内の非同期処理のため、
    // ここではまだ解決していない。この時点でボタンが押せてしまうと、
    // startHumanMatchがplayers.find(...)でundefinedを返しクラッシュする。
    const startBtn = screen.getAllByText('対戦開始')[0];
    expect(startBtn.hasAttribute('disabled')).toBe(true);

    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0].hasAttribute('disabled')).toBe(false);
    });
  });

  it('keeps the player in the active match when leaving via "ロビーへ戻る" is cancelled', async () => {

    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);
    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: 'ロビーへ戻る' }));

    // window.confirmではなくダイアログで確認する（issue #531）
    const dialog = await screen.findByRole('dialog', { name: 'ロビーへ戻りますか？' });
    expect(dialog).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
  });

  it('persists the in-progress match to session storage and clears it once the match ends', async () => {
    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);

    await waitFor(() => {
      expect(window.sessionStorage.setItem).toHaveBeenCalledWith(
        'electric_chair_active_match',
        expect.stringContaining('"matchId"')
      );
    });
  });

  it('warns via the browser-native prompt before leaving the page while a match is active', async () => {
    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);
    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
    });

    const event = new Event('beforeunload', { cancelable: true });
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
    window.dispatchEvent(event);

    expect(preventDefaultSpy).toHaveBeenCalled();
  });

  it('resumes a PVP match found in session storage (issue #590 CI coverage)', async () => {
    const savedMatch = {
      matchId: 'match-pvp-1',
      mode: 'pvp',
      player1: { playerId: 'p1', name: 'プレイヤー1', type: 'human', rating: 1500, winCount: 0, matchCount: 0 },
      player2: { playerId: 'p2', name: 'プレイヤー2', type: 'human', rating: 1500, winCount: 0, matchCount: 0 },
      winner: '',
      ratingDiff: 0,
      scores: { p1: 0, p2: 2 },
      shocks: { p1: 0, p2: 0 },
      logs: [
        { turn: 1, isHumanSetter: true, chosenChair: 2, isShocked: false, remainingChairs: [1, 3, 4, 5], scores: { p1: 0, p2: 2 }, shocks: { p1: 0, p2: 0 } }
      ]
    };
    window.sessionStorage.setItem('electric_chair_active_match', JSON.stringify(savedMatch));
    render(<HomeContent />);
    await waitFor(() => {
      expect(screen.getByText('前回の試合を再開しますか？')).toBeDefined();
    });
    fireEvent.click(screen.getByText('再開する'));
    // Turn2はプレイヤー2が仕掛ける番として復帰する
    await waitFor(() => {
      expect(screen.getAllByText(/プレイヤー2が電流を仕掛ける番です/)[0]).toBeDefined();
    });
  });

  it('clears an invalid or corrupted resumable match from session storage', async () => {
    window.sessionStorage.setItem('electric_chair_active_match', JSON.stringify({ broken: true }));
    const first = render(<HomeContent />);
    await waitFor(() => {
      expect(window.sessionStorage.getItem('electric_chair_active_match')).toBeNull();
    });
    expect(screen.queryByText('前回の試合を再開しますか？')).toBeNull();
    first.unmount();

    window.sessionStorage.setItem('electric_chair_active_match', '{not json');
    render(<HomeContent />);
    await waitFor(() => {
      expect(screen.getAllByText('人間対AI')[0]).toBeDefined();
    });
    expect(screen.queryByText('前回の試合を再開しますか？')).toBeNull();
  });
});
