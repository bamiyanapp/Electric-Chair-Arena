'use client';

// issue #527: page.tsxから抽出した、PVP（ローカル2人対戦）の進行フック。

import { useState } from 'react';
import { applyTurn, createMatch, getCurrentRemainingChairs, resolveWinner } from '@/game/engine';
import type { MatchResult, Player, PvpStage } from '@/game/types';
import type { MatchModeDeps } from './matchModeDeps';
import { sleep } from './useMatchSession';

const createPvpPlayer = (playerId: string, name: string): Player => ({
  playerId, name, type: 'human', rating: 1500, winCount: 0, matchCount: 0,
});

// 指定ターンで電流を仕掛けるのがプレイヤー1かどうか。
const isP1SetterTurn = (turn: number) => turn % 2 !== 0;
const playerLabel = (isP1: boolean) => (isP1 ? 'プレイヤー1' : 'プレイヤー2');
const setterTurnMessage = (turn: number) => `${playerLabel(isP1SetterTurn(turn))}が電流を仕掛ける番です。`;

export function usePvpMatch({ session, matchTokenRef, playSound, setCurrentView }: MatchModeDeps) {
  const { matchResult, setMatchResult, loading, setLoading, board, commitPendingTurn } = session;
  const [pvpStage, setPvpStage] = useState<PvpStage>('LOBBY_START');
  const [pvpSetChair, setPvpSetChair] = useState<number | null>(null);
  const [pvpStatusMessage, setPvpStatusMessage] = useState<string>('');

  const startPvpMatch = () => {
    setLoading(true);
    setMatchResult(createMatch('pvp', createPvpPlayer('p1', 'プレイヤー1'), createPvpPlayer('p2', 'プレイヤー2')));
    setPvpStage('LOBBY_START');
    setPvpStatusMessage('プレイヤー1が電流を仕掛ける番です。プレイヤー2は画面を見ないでください。');
    setPvpSetChair(null);
    board.resetBoard();
    setLoading(false);
  };

  // 中断された試合の復帰時に、手番の案内を戻す。
  const resumePvpMatch = (match: MatchResult) => {
    setPvpStage('LOBBY_START');
    setPvpStatusMessage(setterTurnMessage(match.logs.length + 1));
  };

  const confirmNextPlayer = () => {
    if (!matchResult) return;
    setPvpStage('CHOOSING_CHAIR');
    const isP1Setter = isP1SetterTurn(matchResult.logs.length + 1);
    setPvpStatusMessage(`${playerLabel(!isP1Setter)}の番です。座る椅子を選んでください。`);
  };

  const confirmPvpTurn = () => {
    const newResult = commitPendingTurn();
    if (!newResult) return;
    // 各種ステートをリセット
    setPvpStage('LOBBY_START');
    setPvpSetChair(null);

    if (newResult.winner) {
      setCurrentView('PVP_GAME');
    } else {
      setPvpStatusMessage(setterTurnMessage(newResult.logs.length + 1));
    }
  };

  // プレイヤーが椅子に電流を仕掛ける（pvpStage: LOBBY_START）。
  const setTrap = (chair: number, isP1Setter: boolean) => {
    setPvpSetChair(chair);
    setPvpStage('CONFIRM_NEXT_PLAYER');
    setPvpStatusMessage(`${playerLabel(isP1Setter)}が椅子に仕掛けました。画面を${playerLabel(!isP1Setter)}に渡して、「準備完了」を押してください。`);
  };

  // もう一人のプレイヤーが座る椅子を選ぶ（pvpStage: CHOOSING_CHAIR）。
  const chooseChair = async (chair: number, match: MatchResult) => {
    const token = matchTokenRef.current;
    const turn = match.logs.length + 1;
    const isP1Setter = isP1SetterTurn(turn);
    const chooserName = playerLabel(!isP1Setter);
    const remainingChairs = getCurrentRemainingChairs(match);
    const isShocked = pvpSetChair === chair;

    setPvpStage('REVEALING');
    board.setHighlightedChair(chair);
    setPvpStatusMessage(`${chooserName}が${chair}番の椅子を選択しました！ 運命の瞬間...`);

    await sleep(1500);
    if (matchTokenRef.current !== token) return;

    const { scores, shocks, remainingChairs: nextRemainingChairs } = applyTurn(
      { scores: match.scores, shocks: match.shocks, remainingChairs },
      { chooser: isP1Setter ? 'p2' : 'p1', chosenChair: chair, isShocked }
    );

    if (isShocked) {
      board.setShockedChair(chair);
      playSound('/Electric_Shock.mp3');
      setPvpStatusMessage(`⚡ ビリビリ！ ${chooserName}は椅子 ${chair} を選び、感電しました！`);
    } else {
      playSound('/success.mp3');
      setPvpStatusMessage(`🎉 セーフ！ ${chooserName}は椅子 ${chair} を選びました。(+${chair}点)`);
    }

    board.setTempNextState({
      winner: resolveWinner(scores, shocks, nextRemainingChairs.length, { p1: 'p1', p2: 'p2' }),
      newScores: scores,
      newShocks: shocks,
      newLog: {
        turn,
        isHumanSetter: isP1Setter,
        chosenChair: chair,
        isShocked,
        remainingChairs: nextRemainingChairs,
        scores,
        shocks,
      },
    });
    setPvpStage('SHOW_RESULT');
  };

  const clickPvpChair = async (chair: number) => {
    if (!matchResult || loading) return;
    playSound('/fix.mp3');
    setLoading(true);
    try {
      if (pvpStage === 'LOBBY_START') {
        setTrap(chair, isP1SetterTurn(matchResult.logs.length + 1));
      } else if (pvpStage === 'CHOOSING_CHAIR') {
        await chooseChair(chair, matchResult);
      }
    } catch (e) {
      console.error(e);
      setPvpStatusMessage('エラーが発生しました');
      setPvpStage('LOBBY_START');
    } finally {
      setLoading(false);
    }
  };

  return {
    pvpStage,
    pvpSetChair,
    pvpStatusMessage,
    startPvpMatch,
    resumePvpMatch,
    confirmNextPlayer,
    confirmPvpTurn,
    clickPvpChair,
  };
}
