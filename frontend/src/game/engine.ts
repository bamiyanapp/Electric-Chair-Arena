import { GAME_RULES } from '@/constants/rules';
import type { MatchResult, OpponentAction, OpponentHistory, Player, TempNextState } from './types';

// ゲーム進行の純粋ロジック（issue #527 フェーズ1でpage.tsxから抽出）。
// 演出（sleep・state更新）とは分離し、単体テストと共通フィクスチャ
// （shared-fixtures/game-scenarios.json、issue #529）で検証する。

export type TurnState = {
  scores: { p1: number; p2: number };
  shocks: { p1: number; p2: number };
  remainingChairs: number[];
};

// 1ターンの結果を適用した次の状態を返す純粋関数。
// 感電した場合は座った側のスコアが0にリセットされ、感電回数が増える。
export function applyTurn(
  state: TurnState,
  turn: { chooser: 'p1' | 'p2'; chosenChair: number; isShocked: boolean }
): TurnState {
  const scores = { ...state.scores };
  const shocks = { ...state.shocks };
  if (turn.isShocked) {
    shocks[turn.chooser] += 1;
    scores[turn.chooser] = 0;
  } else {
    scores[turn.chooser] += turn.chosenChair;
  }
  return {
    scores,
    shocks,
    remainingChairs: state.remainingChairs.filter((c) => c !== turn.chosenChair),
  };
}

// 直近ログの残り椅子(無ければ全椅子)を返す。
export function getCurrentRemainingChairs(match: MatchResult): number[] {
  return match.logs.length > 0
    ? match.logs[match.logs.length - 1].remainingChairs
    : Array.from({ length: GAME_RULES.TOTAL_CHAIRS }, (_, i) => i + 1);
}

// issue #167: matchResultの対戦ログから、人間(対戦相手)の観測済み行動履歴を
// 構築する。AIは常にplayer2として対局するため、「人間=player1」の行動を
// 抽出する。選択者の行動(座った椅子)は常に公開情報だが、設置者の行動
// (罠を張った椅子)は感電しない限り明かされないため、isShockedの場合のみ
// setterActionsへ加える。
export function buildOpponentHistory(match: MatchResult): OpponentHistory {
  const setterActions: OpponentAction[] = [];
  const chooserActions: OpponentAction[] = [];
  const allChairs = Array.from({ length: GAME_RULES.TOTAL_CHAIRS }, (_, i) => i + 1);

  match.logs.forEach((log, i) => {
    const availableChairsBeforeTurn = i === 0 ? allChairs : match.logs[i - 1].remainingChairs;
    if (log.isHumanSetter) {
      if (log.isShocked) {
        setterActions.push({ chosenChair: log.chosenChair, availableChairs: availableChairsBeforeTurn });
      }
    } else {
      chooserActions.push({ chosenChair: log.chosenChair, availableChairs: availableChairsBeforeTurn });
    }
  });

  return { setterActions, chooserActions };
}

// 勝敗判定。p1/p2どちらの視点でも同一ロジックを使えるよう、
// 勝者として返すID文字列は呼び出し側から渡す(人間対AIモードは'human'/相手AIのID、
// PVPモードは'p1'/'p2')。
export function resolveWinner(
  scores: { p1: number; p2: number },
  shocks: { p1: number; p2: number },
  remainingChairsCount: number,
  playerIds: { p1: string; p2: string }
): string {
  if (shocks.p1 >= GAME_RULES.MAX_SHOCKS || scores.p2 >= GAME_RULES.WINNING_SCORE) {
    return playerIds.p2;
  }
  if (shocks.p2 >= GAME_RULES.MAX_SHOCKS || scores.p1 >= GAME_RULES.WINNING_SCORE) {
    return playerIds.p1;
  }
  if (remainingChairsCount <= GAME_RULES.MIN_CHAIRS_TO_END) {
    if (scores.p1 !== scores.p2) {
      return scores.p1 > scores.p2 ? playerIds.p1 : playerIds.p2;
    }
    if (shocks.p1 !== shocks.p2) {
      return shocks.p1 < shocks.p2 ? playerIds.p1 : playerIds.p2;
    }
    return 'draw';
  }
  return '';
}

// 開始直後の試合。matchIdはモードが分かるprefixを付ける。
export function createMatch(mode: MatchResult['mode'], player1: Player, player2: Player): MatchResult {
  return {
    matchId: `match-${mode}-${crypto.randomUUID()}`,
    mode,
    player1,
    player2,
    winner: '',
    ratingDiff: 0,
    scores: { p1: 0, p2: 0 },
    shocks: { p1: 0, p2: 0 },
    logs: [],
  };
}

// 確定前の次状態を試合へ反映した、新しい試合を返す。
export function appendTurn(match: MatchResult, pending: TempNextState): MatchResult {
  return {
    ...match,
    winner: pending.winner,
    scores: pending.newScores,
    shocks: pending.newShocks,
    logs: [...match.logs, pending.newLog],
  };
}
