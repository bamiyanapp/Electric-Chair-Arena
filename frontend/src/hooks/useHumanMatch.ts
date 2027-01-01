'use client';

// issue #527: page.tsxから抽出した、人間対AIモードの進行フック。

import { useState } from 'react';
import { applyTurn, buildOpponentHistory, createMatch, getCurrentRemainingChairs, resolveWinner } from '@/game/engine';
import type { GameStep, MatchResult, Player } from '@/game/types';
import { fetchAiMove } from '@/lib/api';
import type { MatchModeDeps } from './matchModeDeps';
import { sleep } from './useMatchSession';

// バックエンド未接続時、選択したAIとは無関係な完全ランダムへフォールバックしたことを
// プレイヤーに明示するためのバナー文言。
const OFFLINE_FALLBACK_MESSAGE = 'オフラインモード: バックエンドに接続できないため、ランダムAIと対戦しています。';

// 人間対AI戦の1ターン（仕掛け側/選ぶ側どちらか一方の処理）が確定した結果。
type GameTurnOutcome = {
  newScores: { p1: number; p2: number };
  newShocks: { p1: number; p2: number };
  nextRemainingChairs: number[];
  chosenChair: number;
  isShocked: boolean;
  aiSetChairsForReveal?: number[];
  aiReasoning?: string;
};

// AI（player2）の視点の状況を添えて、AIの手を取得する。
function requestAiMove(match: MatchResult, role: 'choose' | 'set', remainingChairs: number[]) {
  return fetchAiMove(match.player2.playerId, role, remainingChairs, {
    selfScore: match.scores.p2,
    opponentScore: match.scores.p1,
    selfShocks: match.shocks.p2,
    opponentShocks: match.shocks.p1,
  }, buildOpponentHistory(match));
}

export function useHumanMatch(
  { session, matchTokenRef, playSound, setCurrentView }: MatchModeDeps,
  players: Player[]
) {
  const { matchResult, setMatchResult, loading, setLoading, setAiRatingChange, board, commitPendingTurn } = session;
  const [error, setError] = useState('');
  // 人間対AIモードでの演出管理ステート
  const [gameStep, setGameStep] = useState<GameStep>('IDLE');
  const [statusMessage, setStatusMessage] = useState<string>('');

  const resetProgress = () => {
    setGameStep('IDLE');
    setStatusMessage('');
  };

  // 人間対AI戦を開始する。「対戦開始」ボタンと、結果画面の「同じ相手と再戦」の
  // 両方から呼ばれる共通処理。
  const startHumanMatch = (opponentId: string) => {
    const opponent = players.find(p => p.playerId === opponentId);
    if (!opponent) {
      // プレイヤー一覧の取得が完了する前に対戦開始が押された場合等、
      // opponentIdがまだ有効なプレイヤーを指していないケースのガード。
      // ここで弾かないとmatchResult.player2がundefinedのまま保存され、
      // 描画時にクラッシュしてしまう。
      setError('対戦相手の情報を読み込み中です。少し待ってから再度お試しください。');
      return;
    }
    setLoading(true);
    const human: Player = { playerId: 'human', name: 'あなた (人間)', type: 'human', rating: 1500, winCount: 0, matchCount: 0 };
    setMatchResult(createMatch('human', human, opponent));
    resetProgress();
    board.resetBoard();
    setError('');
    setAiRatingChange(null);
    setLoading(false);
    setCurrentView('GAME');
  };

  const confirmGameTurn = () => {
    const newResult = commitPendingTurn();
    if (!newResult) return;
    setGameStep('IDLE');
    if (newResult.winner) {
      setCurrentView('RESULT');
    }
  };

  // 【人間が仕掛け、AIが選ぶ】。tokenが古くなった場合はundefinedを返す。
  const handleHumanSetsAiChooses = async (
    chair: number,
    match: MatchResult,
    token: number,
    currentRemainingChairs: number[]
  ): Promise<GameTurnOutcome | undefined> => {
    board.setHighlightedChair(chair);
    setGameStep('AI_THINKING');
    setStatusMessage(`あなたは ${chair}番の椅子に電流を仕掛けました。AIが座る椅子を選んでいます...`);
    await sleep(1500);
    if (matchTokenRef.current !== token) return undefined;

    const aiRes = await requestAiMove(match, 'choose', currentRemainingChairs);
    if (matchTokenRef.current !== token) return undefined;
    setError(aiRes.isFallback ? OFFLINE_FALLBACK_MESSAGE : '');
    playSound('/fix.mp3');
    const aiChosenChair = aiRes.chosenChair;
    const humanSetChairs = [chair];

    const isShocked = humanSetChairs.includes(aiChosenChair);

    setGameStep('REVEALING');
    board.setHighlightedChair(aiChosenChair);
    setStatusMessage(`AIは ${aiChosenChair}番の椅子を選択しました！ 運命の瞬間...`);
    await sleep(1500);
    if (matchTokenRef.current !== token) return undefined;

    const { scores: newScores, shocks: newShocks, remainingChairs: nextRemainingChairs } = applyTurn(
      { scores: match.scores, shocks: match.shocks, remainingChairs: currentRemainingChairs },
      { chooser: 'p2', chosenChair: aiChosenChair, isShocked }
    );

    setGameStep('SHOW_RESULT');
    if (isShocked) {
      board.setShockedChair(aiChosenChair);
      playSound('/Electric_Shock.mp3');
      setStatusMessage(`⚡ ビリビリ！ AIは椅子 ${aiChosenChair} を選び、感電しました！`);
    } else {
      playSound('/success.mp3');
      setStatusMessage(`🎉 セーフ！ AIは椅子 ${aiChosenChair} を選びました。(+${aiChosenChair}点)`);
    }

    return { newScores, newShocks, nextRemainingChairs, chosenChair: aiChosenChair, isShocked, aiReasoning: aiRes.reasoning };
  };

  // 【AIが仕掛け、人間が選ぶ】。tokenが古くなった場合はundefinedを返す。
  const handleAiSetsHumanChooses = async (
    chair: number,
    match: MatchResult,
    token: number,
    currentRemainingChairs: number[]
  ): Promise<GameTurnOutcome | undefined> => {
    board.setHighlightedChair(chair);
    setGameStep('REVEALING');
    setStatusMessage(`あなたは ${chair}番の椅子に座ろうとしています... 電流が流れているかチェック中...`);
    await sleep(1500);
    if (matchTokenRef.current !== token) return undefined;

    const aiRes = await requestAiMove(match, 'set', currentRemainingChairs);
    if (matchTokenRef.current !== token) return undefined;
    setError(aiRes.isFallback ? OFFLINE_FALLBACK_MESSAGE : '');
    playSound('/fix.mp3');
    const aiSetChairs = aiRes.setChairs;

    const isShocked = aiSetChairs.includes(chair);

    const { scores: newScores, shocks: newShocks, remainingChairs: nextRemainingChairs } = applyTurn(
      { scores: match.scores, shocks: match.shocks, remainingChairs: currentRemainingChairs },
      { chooser: 'p1', chosenChair: chair, isShocked }
    );

    setGameStep('SHOW_RESULT');
    if (isShocked) {
      board.setShockedChair(chair);
      playSound('/Electric_Shock.mp3');
      setStatusMessage(`⚡ ビリビリ！あなたが選んだ椅子 ${chair} には電流が仕掛けられていました！`);
    } else {
      playSound('/success.mp3');
      setStatusMessage(`🎉 セーフ！椅子 ${chair} に座りました。(+${chair}点)`);
    }

    return { newScores, newShocks, nextRemainingChairs, chosenChair: chair, isShocked, aiSetChairsForReveal: aiSetChairs, aiReasoning: aiRes.reasoning };
  };

  // 勝敗判定・実況取得・次状態の一時保存という、仕掛け側/選ぶ側どちらの
  // ターンでも共通の後処理。
  const finalizeGameTurn = (match: MatchResult, turn: number, isHumanSetter: boolean, outcome: GameTurnOutcome) => {
    const { newScores, newShocks, nextRemainingChairs, chosenChair, isShocked, aiSetChairsForReveal, aiReasoning } = outcome;
    const winner = resolveWinner(newScores, newShocks, nextRemainingChairs.length, { p1: 'human', p2: match.player2.playerId });

    // 実況の取得開始
    board.setCommentary('🎙️ 実況AIが状況を分析中...');
    board.fetchCommentary(
      { scores: newScores, shocks: newShocks, remainingChairs: nextRemainingChairs, winner },
      { isHumanSetter, chosenChair, isShocked }
    );

    // 次の状態を一時的に保存
    board.setTempNextState({
      winner,
      newScores,
      newShocks,
      newLog: {
        turn,
        isHumanSetter,
        chosenChair,
        isShocked,
        remainingChairs: nextRemainingChairs,
        scores: newScores,
        shocks: newShocks,
        reasoning: aiReasoning
      },
      aiSetChairs: aiSetChairsForReveal
    });
  };

  const clickGameChair = async (chair: number) => {
    if (!matchResult || loading || gameStep !== 'IDLE') return;
    const token = matchTokenRef.current;
    const currentRemainingChairs = getCurrentRemainingChairs(matchResult);
    playSound('/fix.mp3');
    setLoading(true);
    try {
      const turn = matchResult.logs.length + 1;
      const isHumanSetter = turn % 2 !== 0;
      const playTurn = isHumanSetter ? handleHumanSetsAiChooses : handleAiSetsHumanChooses;

      const outcome = await playTurn(chair, matchResult, token, currentRemainingChairs);
      if (!outcome) return;

      finalizeGameTurn(matchResult, turn, isHumanSetter, outcome);
    } catch (e) {
      console.error(e);
      setStatusMessage('エラーが発生しました');
      setGameStep('IDLE');
    } finally {
      setLoading(false);
    }
  };

  return {
    error,
    gameStep,
    statusMessage,
    startHumanMatch,
    resumeHumanMatch: resetProgress,
    confirmGameTurn,
    clickGameChair,
  };
}
