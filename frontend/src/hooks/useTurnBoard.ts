'use client';

// issue #527: page.tsxから抽出した、人間対AI・PVPの両モードで共有する盤面の演出状態
// （強調・感電中の椅子、確定前の次状態、実況）のフック。

import React, { useState } from 'react';
import type { TempNextState } from '@/game/types';
import { fetchCommentaryText, type CommentaryAction, type CommentaryGameState } from '@/lib/api';

export function useTurnBoard() {
  const [highlightedChair, setHighlightedChair] = useState<number | null>(null);
  const [shockedChair, setShockedChair] = useState<number | null>(null);
  const [tempNextState, setTempNextState] = useState<TempNextState | null>(null);
  const [commentary, setCommentary] = useState<string>('');

  // fetchCommentaryの呼び出しごとに発行するトークン。応答が返ってきた時点で
  // 最新の呼び出しでなければ(=次のターンが既に始まっていれば)、古い応答で
  // commentaryを上書きしない。
  const commentaryRequestIdRef = React.useRef(0);

  const fetchCommentary = async (state: CommentaryGameState, action: CommentaryAction) => {
    const requestId = (commentaryRequestIdRef.current += 1);
    try {
      const text = await fetchCommentaryText(state, action);
      if (requestId !== commentaryRequestIdRef.current) return;
      setCommentary(text);
    } catch (e) {
      console.warn('Failed to fetch commentary', e);
      // AI手番の取得失敗時と同様、劣化モードであることをエラー文言で主張し続けるのではなく
      // 実況エリア自体を消して静かに縮退させる(表示の有無で失敗を示す)。
      if (requestId === commentaryRequestIdRef.current) {
        setCommentary('');
      }
    }
  };

  const resetBoard = () => {
    setHighlightedChair(null);
    setShockedChair(null);
    setTempNextState(null);
    setCommentary('');
  };

  return {
    highlightedChair,
    setHighlightedChair,
    shockedChair,
    setShockedChair,
    tempNextState,
    setTempNextState,
    commentary,
    setCommentary,
    fetchCommentary,
    resetBoard,
  };
}
