'use client';

// issue #527 フェーズ4: page.tsxから抽出した、効果音の再生とミュート設定のフック。

import React, { useState, useEffect } from 'react';

// 効果音のミュート設定を保存するキーと、既定の再生音量。
const MUTE_STORAGE_KEY = 'electric_chair_muted';
const DEFAULT_SOUND_VOLUME = 0.5;

export function useSound(): {
  isMuted: boolean;
  toggleMute: () => void;
  playSound: (src: string) => void;
} {
  const [isMuted, setIsMuted] = useState(false);

  // マウント時に一度だけ、保存済みのミュート設定を復元する
  useEffect(() => {
    try {
      setIsMuted(localStorage.getItem(MUTE_STORAGE_KEY) === 'true');
    } catch (e) {
      console.warn('Failed to read mute setting from local storage', e);
    }
  }, []);

  const toggleMute = () => {
    setIsMuted(prev => {
      const next = !prev;
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, String(next));
      } catch (e) {
        console.warn('Failed to persist mute setting to local storage', e);
      }
      return next;
    });
  };

  // 同じ効果音を毎回`new Audio()`し直すと再生のたびに要素を生成・破棄することになるため、
  // srcごとにHTMLAudioElementを使い回す。連続再生時に頭出しできるようcurrentTimeをリセットする。
  const audioPoolRef = React.useRef<Map<string, HTMLAudioElement>>(new Map());

  const playSound = (src: string) => {
    if (isMuted) return;
    if (typeof window !== 'undefined' && typeof Audio !== 'undefined') {
      const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
      const url = `${basePath}${src}`;
      let audio = audioPoolRef.current.get(url);
      if (!audio) {
        audio = new Audio(url);
        audio.volume = DEFAULT_SOUND_VOLUME;
        audioPoolRef.current.set(url, audio);
      }
      audio.currentTime = 0;
      audio.play().catch(err => console.warn('Audio play failed:', err));
    }
  };

  return { isMuted, toggleMute, playSound };
}
