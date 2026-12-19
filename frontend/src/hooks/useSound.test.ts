import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useSound } from './useSound';

// issue #527 フェーズ4: page.tsxから抽出したuseSoundの直接テスト。
// ミュート設定の復元・保存と、音声要素の使い回しを固定する。
describe('useSound', () => {
  const play = vi.fn(() => Promise.resolve());
  const audioInstances: { src: string; volume: number; currentTime: number }[] = [];

  beforeEach(() => {
    localStorage.clear();
    play.mockClear();
    audioInstances.length = 0;
    vi.stubGlobal(
      'Audio',
      class {
        volume = 1;
        currentTime = 99;
        constructor(public src: string) {
          audioInstances.push(this);
        }
        play = play;
      }
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('保存済みのミュート設定を復元し、切り替えを保存する', () => {
    localStorage.setItem('electric_chair_muted', 'true');
    const { result } = renderHook(() => useSound());
    expect(result.current.isMuted).toBe(true);

    act(() => result.current.toggleMute());
    expect(result.current.isMuted).toBe(false);
    expect(localStorage.getItem('electric_chair_muted')).toBe('false');
  });

  it('ミュート中は再生せず、解除後は同じsrcの音声要素を使い回して頭出しする', () => {
    localStorage.setItem('electric_chair_muted', 'true');
    const { result } = renderHook(() => useSound());
    act(() => result.current.playSound('/success.mp3'));
    expect(play).not.toHaveBeenCalled();

    act(() => result.current.toggleMute());
    act(() => result.current.playSound('/success.mp3'));
    act(() => result.current.playSound('/success.mp3'));
    expect(audioInstances).toHaveLength(1);
    expect(audioInstances[0].volume).toBe(0.5);
    expect(audioInstances[0].currentTime).toBe(0);
    expect(play).toHaveBeenCalledTimes(2);
  });
});
