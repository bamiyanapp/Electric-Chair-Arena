import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { HomeContent } from './page';
import * as navigation from 'next/navigation';
import { MATCHES_STORAGE_KEY } from '@/game/storage';

// issue #535: 純関数だけでなく、決着からlocalStorage保存までの経路で上限を固定する。
// page.test.tsxは行数上限に近いため、別ファイルにしている。

vi.mock('next/navigation', () => ({
  useRouter: vi.fn(),
  useSearchParams: vi.fn(),
  usePathname: vi.fn(),
}));

// 2回の感電で決着させ、対戦の手数を減らす
vi.mock('@/constants/rules', () => ({
  GAME_RULES: {
    TOTAL_CHAIRS: 5,
    WINNING_SCORE: 10,
    MAX_SHOCKS: 2,
    MIN_CHAIRS_TO_END: 1,
  }
}));

describe('saved match history limit (issue #535)', () => {
  const originalSetTimeout = global.setTimeout;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();

    // jsdomは音声再生を実装していない
    vi.stubGlobal('Audio', vi.fn(function () {
      return { play: () => Promise.resolve() };
    }));

    // 演出の1500ms待ちは省略する
    vi.stubGlobal('setTimeout', (cb: () => void, ms?: number) =>
      originalSetTimeout(cb, ms === 1500 ? 0 : ms));

    let view: string | null = null;
    vi.mocked(navigation.useRouter).mockReturnValue({
      push: vi.fn((url: string) => {
        view = /view=([^&]+)/.exec(url)?.[1] ?? null;
      }),
      replace: vi.fn(),
    } as unknown as ReturnType<typeof navigation.useRouter>);
    vi.mocked(navigation.useSearchParams).mockReturnValue({
      get: () => view,
      toString: () => '',
    } as unknown as ReturnType<typeof navigation.useSearchParams>);
    vi.mocked(navigation.usePathname).mockReturnValue('/');
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  // 100件は101件目の保存、150件は既に上限を超えている端末を表す
  it.each([100, 150])('keeps only the latest 100 matches when a match ends with %i already stored', async (storedCount) => {
    // 保存形式は新しい順なので、番号が大きいほど古い
    const stored = Array.from({ length: storedCount }, (_, i) => ({
      matchId: `match-${i}`,
      player1Id: 'human',
      player2Id: 'ai-okano',
      winnerId: 'human',
      ratingDiff: 10,
      createdAt: new Date(Date.UTC(2026, 0, 1) - i * 60_000).toISOString(),
      logs: [],
    }));
    localStorage.setItem(MATCHES_STORAGE_KEY, JSON.stringify(stored));

    // 人間が#1と#2に仕掛けてAIが2回感電し、人間が勝つ
    const aiMoves = [
      { chosenChair: 1, setChairs: [] },
      { chosenChair: 0, setChairs: [5] },
      { chosenChair: 2, setChairs: [] },
    ];
    vi.stubGlobal('fetch', vi.fn((url: string | URL | Request) => {
      const body = url.toString().includes('ai-move') ? aiMoves.shift() : {};
      return Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);
    }));

    render(<HomeContent />);
    fireEvent.click(screen.getByRole('button', { name: /人間対AI/ }));
    fireEvent.click((await screen.findAllByText('対戦開始'))[0]);

    const clickChair = (label: string) =>
      fireEvent.click(screen.getAllByRole('button').filter(b => b.textContent?.includes(label))[0]);

    await screen.findAllByText(/電流を仕掛ける椅子を選んでください/);
    clickChair('#1');
    fireEvent.click((await screen.findAllByText('次のターンへ'))[0]);
    await screen.findAllByText(/安全だと思う椅子を選んで座ってください/);
    clickChair('#3');
    fireEvent.click((await screen.findAllByText('次のターンへ'))[0]);
    await screen.findAllByText(/電流を仕掛ける椅子を選んでください/);
    clickChair('#2');
    fireEvent.click((await screen.findAllByText('最終結果を見る'))[0]);

    await waitFor(() => {
      const saved: { matchId: string }[] = JSON.parse(localStorage.getItem(MATCHES_STORAGE_KEY)!);
      expect(saved).toHaveLength(100);
      expect(stored.map(m => m.matchId)).not.toContain(saved[0].matchId);
      // 新しい1件の後ろは直近99件がそのまま残り、古い分は削除されている
      expect(saved.slice(1)).toEqual(stored.slice(0, 99));
    });
  });
});
