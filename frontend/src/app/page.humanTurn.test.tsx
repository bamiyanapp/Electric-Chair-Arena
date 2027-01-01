import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { HomeContent } from './page';
import { setupHomeTest, type FetchUrl, originalSetTimeout } from '@/test-utils/homeTestSetup';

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

describe('Home Component: 人間対AIのターン進行', () => {
  setupHomeTest();

  it('can navigate to GAME, start a match and play a turn (human setting)', async () => {
    render(<HomeContent />);
    
    const gameBtn = screen.getByRole('button', { name: /人間対AI/ });
    fireEvent.click(gameBtn);
    
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByText('対戦開始')[0]);

    await waitFor(() => {
      expect(screen.getAllByText('あなたの番です: 電流を仕掛ける椅子を選んでください (AIが座る椅子を選びます)', { exact: false }).length).toBeGreaterThan(0);
    });

    // 椅子クリック (Turn 1: Human is setter)
    const chairBtns = screen.getAllByRole('button').filter(b => b.textContent?.includes('#2'));
    fireEvent.click(chairBtns[0]); // 仕掛ける

    await waitFor(() => {
      expect(screen.getAllByText(/最終結果を見る|次のターンへ/)[0]).toBeDefined();
    });
  });

  it('ignores a stale turn resolution that completes while away from the game, instead of silently advancing the turn in the background', async () => {
    // 1500msのsleepを意図的に解決させず、後から手動で解決できるようにする
    let resolveStaleSleep: (() => void) | null = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (global as any).setTimeout = (cb: any, ms?: number, ...args: any[]) => {
      if (ms === 1500) {
        resolveStaleSleep = () => cb(...args);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return {} as any;
      }
      return originalSetTimeout(cb, ms, ...args);
    };

    render(<HomeContent />);

    // ターン1を開始し、1500msのsleep(AI思考中)で一時停止させる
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
      expect(resolveStaleSleep).not.toBeNull();
    });
    await waitFor(() => {
      expect(screen.getAllByText(/AIが座る椅子を選んでいます/)[0]).toBeDefined();
    });

    // ターン処理が一時停止している間にロビーへ戻る（確認ダイアログで承諾する）
    fireEvent.click(screen.getByRole('button', { name: 'ロビーへ戻る' }));
    const leaveDialog = await screen.findByRole('dialog', { name: 'ロビーへ戻りますか？' });
    fireEvent.click(leaveDialog.querySelectorAll('button')[0]);
    await waitFor(() => {
      expect(screen.getAllByText('人間対AI')[0]).toBeDefined();
    });

    // ロビーにいる間に、古いターン処理(sleep)が今になって解決する。
    // ロビーへ戻った時点で試合は破棄されているため、これが例外を投げたり
    // ロビーの表示を書き換えたりしてはならない
    await act(async () => {
      resolveStaleSleep!();
      await Promise.resolve();
    });
    expect(screen.getAllByText('人間対AI')[0]).toBeDefined();

    // 「ロビーへ戻る」で確認ダイアログに応じた時点で試合は破棄されるため、
    // 再度「人間対AI」を選んでも離脱前の状態は残っておらず、対戦相手選択画面
    // (対戦開始ボタン)から始まる
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    expect(screen.queryByText(/AIが座る椅子を選んでいます/)).toBeNull();
    expect(screen.queryByText(/最終結果を見る|次のターンへ/)).toBeNull();
  });

  it('hides the commentary placeholder instead of leaving it stuck when the commentary fetch fails', async () => {
    const defaultFetch = global.fetch;
    global.fetch = vi.fn((url: FetchUrl, ...args) => {
      if (url.toString().includes('generate-commentary')) {
        return Promise.resolve({ ok: false, json: () => Promise.resolve({}) } as Response);
      }
      return defaultFetch(url, ...args);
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

    // 失敗時にエラー文言を出し続けるのではなく、実況エリア自体を消して
    // 「🎙️ 実況AIが状況を分析中...」のプレースホルダーが残り続けないことを確認する
    await waitFor(() => {
      expect(screen.queryByText(/実況AIが状況を分析中/)).toBeNull();
    });
    expect(screen.queryByText('解説の取得に失敗しました。')).toBeNull();
  });

  it('shows an offline-mode banner when the AI move API is unreachable and falls back to a random opponent', async () => {
    global.fetch = vi.fn((url: FetchUrl) => {
      if (url.toString().includes('ai-move')) {
        return Promise.reject(new Error('Network error'));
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
      expect(screen.getAllByText(/オフラインモード/)[0]).toBeDefined();
    });
  });

  it('does not show the offline-mode banner when the AI move API responds normally', async () => {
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
    expect(screen.queryByText(/オフラインモード/)).toBeNull();
  });

  it('does not let a stale commentary response overwrite a newer turn (out-of-order network race)', async () => {
    const commentaryResolvers: Array<(value: unknown) => void> = [];
    let aiMoveCount = 0;
    global.fetch = vi.fn((url: FetchUrl) => {
      const urlStr = url.toString();
      if (urlStr.includes('generate-commentary')) {
        return new Promise((resolve) => { commentaryResolvers.push(resolve as (value: unknown) => void); }) as Promise<Response>;
      }
      if (urlStr.includes('ai-move')) {
        aiMoveCount++;
        if (aiMoveCount === 1) return Promise.resolve({ ok: true, json: () => Promise.resolve({ chosenChair: 1, setChairs: [] }) } as Response);
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ chosenChair: 0, setChairs: [3] }) } as Response);
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response);
    });

    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);

    // ターン1: 人間が#1に仕掛ける -> コメンタリー取得(#1)が発行される(まだ応答しない)
    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
    });
    const chairBtns1 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#1'));
    fireEvent.click(chairBtns1[0]);

    await waitFor(() => {
      expect(commentaryResolvers).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.getAllByText('次のターンへ')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('次のターンへ')[0]);

    // ターン2: AIが仕掛け、人間が#4を選ぶ -> コメンタリー取得(#2)が発行される
    await waitFor(() => {
      expect(screen.getAllByText(/安全だと思う椅子を選んで座ってください/)[0]).toBeDefined();
    });
    const chairBtns2 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#4'));
    fireEvent.click(chairBtns2[0]);

    await waitFor(() => {
      expect(commentaryResolvers).toHaveLength(2);
    });

    // ターン2の応答を先に返す
    await act(async () => {
      commentaryResolvers[1]({ ok: true, json: () => Promise.resolve({ commentary: 'ターン2の実況' }) });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getAllByText('ターン2の実況')[0]).toBeDefined();
    });

    // 遅延していたターン1の応答が後から返ってきても、ターン2の実況を上書きしてはならない
    await act(async () => {
      commentaryResolvers[0]({ ok: true, json: () => Promise.resolve({ commentary: 'ターン1の実況(古い)' }) });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.queryByText('ターン1の実況(古い)')).toBeNull();
    expect(screen.getAllByText('ターン2の実況')[0]).toBeDefined();
  });
});
