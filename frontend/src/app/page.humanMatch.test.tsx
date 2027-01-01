import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

describe('Home Component: 人間対AIの盤面と決着', () => {
  setupHomeTest();

  it('shows an electric design (not the thinking-face emoji) on the chair while setting the trap', async () => {
    // このテストでは1.5秒のsleepを自動解決させず、AI_THINKING中（罠を設定した直後）の表示を検証する
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (global as any).setTimeout = (cb: any, ms?: number, ...args: any[]) => {
      if (ms === 1500) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return {} as any;
      }
      return originalSetTimeout(cb, ms, ...args);
    };

    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));

    // プレイヤー一覧のロード完了前（ボタンdisabled中）にクリックすると
    // イベントが握りつぶされ後続のwaitForがタイムアウトするため、disabled
    // 解除まで待ってからクリックする。
    await waitFor(() => {
      expect((screen.getAllByText('対戦開始')[0] as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);

    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
    });

    const chairBtns = screen.getAllByRole('button').filter(b => b.textContent?.includes('#2'));
    fireEvent.click(chairBtns[0]);

    await waitFor(() => {
      expect(screen.getAllByText(/AIが座る椅子を選んでいます/)[0]).toBeDefined();
    });

    const trapSetBtn = screen.getAllByRole('button').find(b => b.textContent?.includes('#2'));
    expect(trapSetBtn?.textContent?.includes('⚡')).toBe(true);
    expect(trapSetBtn?.textContent?.includes('🤔')).toBe(false);
  });

  it('plays game until end and tests various conditions', async () => {
    let aiMoveCount = 0;
    global.fetch = vi.fn((url: FetchUrl) => {
      const urlStr = url.toString();
      if (urlStr.includes('ai-move')) {
        aiMoveCount++;
        if (aiMoveCount === 1) return Promise.resolve({ ok: true, json: () => Promise.resolve({ chosenChair: 1, setChairs: [] }) } as Response);
        if (aiMoveCount === 2) return Promise.resolve({ ok: true, json: () => Promise.resolve({ chosenChair: 0, setChairs: [3] }) } as Response);
        if (aiMoveCount === 3) return Promise.resolve({ ok: true, json: () => Promise.resolve({ chosenChair: 2, setChairs: [] }) } as Response);
      }
      if (urlStr.includes('save-match')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response);
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response);
    });

    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);

    // Turn 1: Human sets 1, AI chooses 1 -> AI shocked
    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
    });
    
    const chairBtns1 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#1'));
    fireEvent.click(chairBtns1[0]);

    await waitFor(() => {
      expect(screen.getAllByText('次のターンへ')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('次のターンへ')[0]);

    // Turn 2: AI sets 3, Human chooses 4 -> Human safe
    await waitFor(() => {
      expect(screen.getAllByText(/安全だと思う椅子を選んで座ってください/)[0]).toBeDefined();
    });

    const chairBtns2 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#4'));
    fireEvent.click(chairBtns2[0]);

    await waitFor(() => {
      expect(screen.getAllByText('次のターンへ')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('次のターンへ')[0]);

    // Turn 3: Human sets 2, AI chooses 2 -> AI shocked (AI shocks = 2 -> GAME OVER)
    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
    });

    const chairBtns3 = screen.getAllByRole('button').filter(b => b.textContent?.includes('#2'));
    fireEvent.click(chairBtns3[0]);

    await waitFor(() => {
      expect(screen.getAllByText('最終結果を見る')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('最終結果を見る')[0]);

    // 結果画面が表示されるか
    await waitFor(() => {
      expect(screen.getAllByText('WINNER')[0]).toBeDefined();
      expect(screen.getAllByText('あなた (人間)')[0]).toBeDefined();
    });
  });

  it('reveals all AI-set trap chairs on result even when the human chooses safely', async () => {
    global.fetch = vi.fn((url: FetchUrl) => {
      const urlStr = url.toString();
      if (urlStr.includes('ai-move')) {
        // AIが2番・3番の複数の椅子に電流を仕掛ける
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ chosenChair: 0, setChairs: [2, 3] }) } as Response);
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response);
    });

    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));

    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);

    // Turn 1: AIが仕掛け、人間が選ぶ番 (turn番号が偶数の場合に相当するロジックだが、初回は人間が仕掛ける番のため
    // 一度仕掛けて次のターンでAIが仕掛ける番に進める)
    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
    });
    const setupChairBtns = screen.getAllByRole('button').filter(b => b.textContent?.includes('#1'));
    fireEvent.click(setupChairBtns[0]);

    await waitFor(() => {
      expect(screen.getAllByText('次のターンへ')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('次のターンへ')[0]);

    // Turn 2: AIが2番・3番に電流を仕掛け、人間は安全な4番を選ぶ
    await waitFor(() => {
      expect(screen.getAllByText(/安全だと思う椅子を選んで座ってください/)[0]).toBeDefined();
    });
    const safeChairBtns = screen.getAllByRole('button').filter(b => b.textContent?.includes('#4'));
    fireEvent.click(safeChairBtns[0]);

    await waitFor(() => {
      expect(screen.getAllByText('次のターンへ')[0]).toBeDefined();
    });

    // 答え合わせ画面で、AIが仕掛けた2番・3番の椅子がどちらも⚡付きで明示されている
    const trapChairBtn2 = screen.getAllByRole('button').find(
      b => b.textContent?.includes('#2') && b.textContent?.includes('⚡')
    );
    const trapChairBtn3 = screen.getAllByRole('button').find(
      b => b.textContent?.includes('#3') && b.textContent?.includes('⚡')
    );
    expect(trapChairBtn2).toBeDefined();
    expect(trapChairBtn3).toBeDefined();

    fireEvent.click(screen.getAllByText('次のターンへ')[0]);

    // 次のターンに進むと、3番の椅子は通常表示に戻る (まだ選択可能なため)
    await waitFor(() => {
      const resetChairBtn = screen.getAllByRole('button').find(b => b.textContent?.includes('#3'));
      expect(resetChairBtn?.textContent?.includes('🪑')).toBe(true);
    });
  });

  it('recovers to an operable IDLE state instead of crashing when the AI response is malformed', async () => {
    global.fetch = vi.fn((url: FetchUrl) => {
      const urlStr = url.toString();
      if (urlStr.includes('ai-move')) {
        // setChairsが欠落した不正なレスポンス。AIが仕掛ける番でaiSetChairs.includes(...)が
        // 例外を投げ、handleGameChairClickのcatchブロックに到達することを確認する。
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ chosenChair: 0 }) } as Response);
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response);
    });

    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    await waitFor(() => {
      expect(screen.getAllByText('対戦開始')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('対戦開始')[0]);

    // Turn1: 人間が仕掛ける番を1回消化し、Turn2でAIが仕掛ける番(不正レスポンス)に進める
    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください/)[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByRole('button').filter(b => b.textContent?.includes('#1'))[0]);
    await waitFor(() => {
      expect(screen.getAllByText('次のターンへ')[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByText('次のターンへ')[0]);

    // Turn2: AIが仕掛け、人間が選ぶと不正なレスポンスにより例外が発生する
    await waitFor(() => {
      expect(screen.getAllByText(/安全だと思う椅子を選んで座ってください/)[0]).toBeDefined();
    });
    fireEvent.click(screen.getAllByRole('button').filter(b => b.textContent?.includes('#3'))[0]);

    // クラッシュせず、gameStepがIDLEに戻ってターン開始プロンプトが再表示され、
    // プレイヤーが操作を継続できる状態に復帰していること(catchブロックのリカバリを検証)。
    await waitFor(() => {
      expect(screen.getAllByText(/電流を仕掛ける椅子を選んでください|安全だと思う椅子を選んで座ってください/)[0]).toBeDefined();
    });
    const nextChairBtn = screen.getAllByRole('button').filter(b => b.textContent?.includes('#'));
    expect(nextChairBtn.some(b => !b.hasAttribute('disabled'))).toBe(true);
  });
});
