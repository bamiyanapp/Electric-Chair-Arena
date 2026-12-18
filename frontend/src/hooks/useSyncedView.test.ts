import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import * as navigation from 'next/navigation';
import { useSyncedView } from './useSyncedView';

vi.mock('next/navigation', () => ({
  useRouter: vi.fn(),
  useSearchParams: vi.fn(),
  usePathname: vi.fn(),
}));

// issue #527 フェーズ4: page.tsxから抽出したuseSyncedViewの直接テスト。
// URLのviewパラメータとcurrentViewの双方向同期と、ロビー離脱時の
// matchTokenRef増加を固定する。
describe('useSyncedView', () => {
  let mockPush: ReturnType<typeof vi.fn>;
  let viewParam: string | null;

  const mockNavigation = () => {
    vi.mocked(navigation.useRouter).mockReturnValue({
      push: mockPush,
    } as unknown as ReturnType<typeof navigation.useRouter>);
    vi.mocked(navigation.useSearchParams).mockReturnValue({
      get: (key: string) => (key === 'view' ? viewParam : null),
      toString: () => (viewParam ? `view=${viewParam}` : ''),
    } as unknown as ReturnType<typeof navigation.useSearchParams>);
    vi.mocked(navigation.usePathname).mockReturnValue('/');
  };

  beforeEach(() => {
    vi.useFakeTimers();
    viewParam = null;
    mockPush = vi.fn((url: string) => {
      const match = url.match(/view=([^&]+)/);
      viewParam = match ? match[1] : null;
    });
    mockNavigation();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('viewパラメータが無ければLOBBY、あればその画面から始まる', () => {
    const { result, unmount } = renderHook(() => useSyncedView());
    expect(result.current.currentView).toBe('LOBBY');
    unmount();

    viewParam = 'LEADERBOARD';
    mockNavigation();
    const second = renderHook(() => useSyncedView());
    expect(second.result.current.currentView).toBe('LEADERBOARD');
  });

  it('setCurrentViewで画面が変わりURLへpushされる', () => {
    const { result, rerender } = renderHook(() => useSyncedView());
    act(() => result.current.setCurrentView('GAME'));
    expect(result.current.currentView).toBe('GAME');
    expect(mockPush).toHaveBeenCalledWith('/?view=GAME', { scroll: false });

    // URL側が追いついた後の再レンダーでも巻き戻らない
    mockNavigation();
    rerender();
    expect(result.current.currentView).toBe('GAME');
  });

  it('LOBBYへ戻るとviewパラメータが消え、matchTokenRefが増える', () => {
    viewParam = 'GAME';
    mockNavigation();
    const { result } = renderHook(() => useSyncedView());
    const tokenBefore = result.current.matchTokenRef.current;
    act(() => result.current.setCurrentView('LOBBY'));
    expect(result.current.currentView).toBe('LOBBY');
    expect(mockPush).toHaveBeenCalledWith('/', { scroll: false });
    expect(result.current.matchTokenRef.current).toBe(tokenBefore + 1);
  });

  it('URL反映が遅れても古いviewで巻き戻らず、2秒後にガードが解ける', () => {
    // router.pushしてもURLが反映されない状況を再現する
    mockPush = vi.fn();
    mockNavigation();
    const { result, rerender } = renderHook(() => useSyncedView());
    act(() => result.current.setCurrentView('RESULT'));
    rerender();
    expect(result.current.currentView).toBe('RESULT');

    // ガード解除後はURL側（LOBBY）へ同期する
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    rerender();
    expect(result.current.currentView).toBe('LOBBY');
  });
});
