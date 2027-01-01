// ゲームの型定義（issue #527 フェーズ1でpage.tsxから抽出）。

export type Player = {
  playerId: string;
  name: string;
  type: string;
  rating: number;
  winCount: number;
  matchCount: number;
};

export type GameLog = {
  turn: number;
  isHumanSetter: boolean;
  chosenChair: number;
  isShocked: boolean;
  remainingChairs: number[];
  scores?: { p1: number; p2: number };
  shocks?: { p1: number; p2: number };
  reasoning?: string;
};

// issue #167: AIへ渡す、人間(対戦相手)の観測済み行動履歴。
export type OpponentAction = { chosenChair: number; availableChairs: number[] };
export type OpponentHistory = { setterActions: OpponentAction[]; chooserActions: OpponentAction[] };

export type MatchResult = {
  matchId: string;
  mode: 'human' | 'pvp';
  player1: Player;
  player2: Player;
  winner: string;
  ratingDiff: number;
  scores: { p1: number; p2: number };
  shocks: { p1: number; p2: number };
  logs: GameLog[];
};

export type MatchRecord = {
  matchId: string;
  player1Id: string;
  player2Id: string;
  winnerId: string;
  ratingDiff: number;
  createdAt: string;
  logs: GameLog[];
  scores?: { p1: number; p2: number };
  shocks?: { p1: number; p2: number };
  // 新規保存分にのみ付与される明示的なモード。matchIdの文字列prefixに
  // 頼らずモードを判定するための型付きフィールド。無い場合(旧データ)は
  // 呼び出し側でmatchIdからの推測にフォールバックする。
  mode?: 'human' | 'pvp';
};

// 対戦画面の進行段階（PVPモード・人間対AIモード）。
export type PvpStage = 'LOBBY_START' | 'SETTING_CHAIR' | 'CONFIRM_NEXT_PLAYER' | 'CHOOSING_CHAIR' | 'REVEALING' | 'SHOW_RESULT';
export type GameStep = 'IDLE' | 'AI_THINKING' | 'REVEALING' | 'SHOW_RESULT';

// 確定前（「次のターンへ」を押す前）の次状態。
export type TempNextState = {
  winner: string;
  newScores: { p1: number; p2: number };
  newShocks: { p1: number; p2: number };
  newLog: GameLog;
  aiSetChairs?: number[];
};
