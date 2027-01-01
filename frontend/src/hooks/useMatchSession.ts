'use client';

// issue #527: page.tsxから抽出した、人間対AI・PVPの両モードで共有する試合の状態と、
// ターン確定・保存の処理のフック。

import { useState } from 'react';
import { appendTurn } from '@/game/engine';
import type { MatchResult } from '@/game/types';
import { saveMatchRecord } from '@/lib/api';
import { storeMatchLocally, toMatchRecord } from '@/lib/matchHistory';
import { useTurnBoard } from './useTurnBoard';

// 演出の待ち時間を入れる。
export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export function useMatchSession() {
  const [loading, setLoading] = useState(false);
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);
  // 直近の人間対AI戦で確定したAI側のレーティング変動(結果画面表示用)。
  // 対戦開始時にリセットし、save-matchのレスポンスが返り次第セットする。
  const [aiRatingChange, setAiRatingChange] = useState<{ before: number; diff: number } | null>(null);
  const board = useTurnBoard();

  const saveMatch = async (matchData: MatchResult) => {
    const matchRecord = toMatchRecord(matchData);
    // 常にLocalStorageにも保存する
    storeMatchLocally(matchRecord);

    const saved = await saveMatchRecord(matchRecord, matchData.mode === 'human');
    // 対AI戦の場合、確定したAI側のレーティング変動を結果画面に反映する
    if (saved && typeof saved.aiRatingDiff === 'number') {
      setAiRatingChange({ before: matchData.player2.rating, diff: saved.aiRatingDiff });
    }
  };

  // 確定前の次状態を試合へ反映し、決着していれば保存する。反映後の試合を返す。
  // 反映するものが無い場合はnull。
  const commitPendingTurn = (): MatchResult | null => {
    if (!matchResult || !board.tempNextState) return null;
    // updater関数は純粋でなければならない(StrictMode等で二重実行されうる)ため、
    // 保存APIの呼び出しはupdaterの外で1回だけ行う(#520)。
    const newResult = appendTurn(matchResult, board.tempNextState);
    setMatchResult(newResult);
    if (newResult.winner) {
      saveMatch(newResult);
    }
    board.resetBoard();
    return newResult;
  };

  return {
    loading,
    setLoading,
    matchResult,
    setMatchResult,
    aiRatingChange,
    setAiRatingChange,
    board,
    commitPendingTurn,
  };
}

export type MatchSession = ReturnType<typeof useMatchSession>;
