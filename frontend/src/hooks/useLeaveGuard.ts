'use client';

// issue #527: page.tsxから抽出した、対戦中の離脱を防ぐフック（ブラウザの離脱警告と
// 「ロビーへ戻る」の確認ダイアログ）。

import { useState, useEffect } from 'react';
import type { MatchResult } from '@/game/types';
import type { ViewName } from './useSyncedView';

// 対戦中（ヘッダー非表示・離脱確認の対象）かどうかを判定する。
function computeIsGameActive(currentView: ViewName, matchResult: MatchResult | null): boolean {
  return !!(
    (currentView === 'GAME' && matchResult && matchResult.mode === 'human') ||
    (currentView === 'PVP_GAME' && matchResult && matchResult.mode === 'pvp')
  );
}

export function useLeaveGuard({
  currentView,
  matchResult,
  setMatchResult,
  setCurrentView,
}: {
  currentView: ViewName;
  matchResult: MatchResult | null;
  setMatchResult: (match: MatchResult | null) => void;
  setCurrentView: (view: ViewName) => void;
}) {
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const isGameActive = computeIsGameActive(currentView, matchResult);

  // 対戦画面を表示中はタブを閉じる/リロードする操作にブラウザ標準の離脱警告を出す
  useEffect(() => {
    if (!isGameActive) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isGameActive]);

  // 進行中の試合を持ったままロビーへ戻ろうとした場合のみ確認ダイアログを出す
  const leaveToLobby = () => {
    setShowLeaveConfirm(false);
    // matchResultを残したままロビーへ戻ると、再度同じモードへ入った際に
    // isGameActiveが真のままになり、対戦相手選択画面をスキップして
    // 直前の(決着済みの)試合結果表示にジャンプしてしまう。
    setMatchResult(null);
    setCurrentView('LOBBY');
  };

  const requestLeave = () => {
    const hasUnfinishedMatch = isGameActive && !!matchResult && !matchResult.winner;
    if (hasUnfinishedMatch) {
      // window.confirmではなく、アプリの見た目に揃えたダイアログで確認する
      // （issue #531）。beforeunloadの離脱警告はブラウザ標準のままである。
      setShowLeaveConfirm(true);
      return;
    }
    leaveToLobby();
  };

  const cancelLeave = () => setShowLeaveConfirm(false);

  return { isGameActive, showLeaveConfirm, requestLeave, leaveToLobby, cancelLeave };
}
