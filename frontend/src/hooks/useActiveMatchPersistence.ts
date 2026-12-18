'use client';

// issue #527 フェーズ4: page.tsxから抽出した、進行中の試合の
// sessionStorageへの保存・復帰確認のフック。

import React, { useState, useEffect } from 'react';
import type { MatchResult } from '@/game/types';
import { ACTIVE_MATCH_STORAGE_KEY, isValidMatchResult } from '@/game/storage';

// 試合が進行中の間だけsessionStorageへ保存し、マウント時に前回リロード等で
// 失われた進行中の試合があれば復帰候補（resumableMatch）として提示する。
// 復帰確認待ちの間は保存用effectがsessionStorageを上書き・削除してしまわない
// よう、pendingResumeRefで同期的にガードする（同一コミット内ではstateの
// 更新がまだ他のeffectのクロージャに反映されないため、stateではなくrefで
// 共有する）。
export function useActiveMatchPersistence(matchResult: MatchResult | null): {
  resumableMatch: MatchResult | null;
  consumeResumableMatch: () => MatchResult | null;
  discardResumableMatch: () => void;
} {
  // リロード等で失われた進行中の試合をsessionStorageから復元できる場合に保持する
  const [resumableMatch, setResumableMatch] = useState<MatchResult | null>(null);
  const pendingResumeRef = React.useRef(false);

  // マウント時に一度だけ、前回リロード等で失われた進行中の試合が無いか確認する
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(ACTIVE_MATCH_STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (isValidMatchResult(parsed) && !parsed.winner) {
          pendingResumeRef.current = true;
          setResumableMatch(parsed);
        } else {
          sessionStorage.removeItem(ACTIVE_MATCH_STORAGE_KEY);
        }
      }
    } catch (e) {
      console.warn('Failed to restore active match from session storage', e);
    }
  }, []);

  // 試合が進行中の間だけsessionStorageへ保存し、決着後や試合開始前はクリアする
  useEffect(() => {
    if (pendingResumeRef.current) return;
    try {
      if (matchResult && !matchResult.winner) {
        sessionStorage.setItem(ACTIVE_MATCH_STORAGE_KEY, JSON.stringify(matchResult));
      } else {
        sessionStorage.removeItem(ACTIVE_MATCH_STORAGE_KEY);
      }
    } catch (e) {
      console.warn('Failed to persist active match to session storage', e);
    }
  }, [matchResult]);

  // 復帰を受け入れる。ガードを外して復帰候補を返し、以降は保存用effectが
  // 復帰した試合をそのまま保存し直す。
  const consumeResumableMatch = (): MatchResult | null => {
    if (!resumableMatch) return null;
    pendingResumeRef.current = false;
    setResumableMatch(null);
    return resumableMatch;
  };

  const discardResumableMatch = () => {
    pendingResumeRef.current = false;
    try {
      sessionStorage.removeItem(ACTIVE_MATCH_STORAGE_KEY);
    } catch (e) {
      console.warn('Failed to clear active match from session storage', e);
    }
    setResumableMatch(null);
  };

  return { resumableMatch, consumeResumableMatch, discardResumableMatch };
}
