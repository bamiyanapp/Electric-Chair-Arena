// バックエンドAPIクライアント（issue #527 フェーズ2でpage.tsxから抽出）。
// 状態管理やフォールバック表示は呼び出し側に残し、ここは通信と
// 応答の取り出しだけを行う。失敗時は例外を投げるかnullを返し、
// 呼び出し側の既存の縮退経路へ合流させる。

import { fetchWithTimeout, API_TIMEOUT_MS, SAVE_MATCH_TIMEOUT_MS } from './fetchWithTimeout';
import type { MatchRecord, OpponentHistory, Player } from '@/game/types';

const DEFAULT_API_URL = 'http://localhost:3000/dev';
let hasWarnedMissingApiUrl = false;

// NEXT_PUBLIC_API_URLが未設定の場合、開発用のlocalhostへ静かにフォールバック
// すると本番ビルドでAPI呼び出しが全て失敗する事故に気づきにくいため、
// 未設定時は一度だけ警告を出す。
export function getApiUrl(): string {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!apiUrl && !hasWarnedMissingApiUrl) {
    hasWarnedMissingApiUrl = true;
    console.warn(
      `NEXT_PUBLIC_API_URL is not set. Falling back to ${DEFAULT_API_URL}, which will not work in production.`
    );
  }
  return apiUrl || DEFAULT_API_URL;
}

export type CommentaryGameState = {
  scores: { p1: number; p2: number };
  shocks: { p1: number; p2: number };
  remainingChairs: number[];
  winner: string;
};

export type CommentaryAction = {
  isHumanSetter: boolean;
  chosenChair: number;
  isShocked: boolean;
};

// 実況文を取得する。応答に実況が無い場合は空文字、失敗時は例外。
export async function fetchCommentaryText(
  state: CommentaryGameState,
  action: CommentaryAction
): Promise<string> {
  return fetchWithTimeout(
    `${getApiUrl()}/generate-commentary`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameState: state, action }),
    },
    API_TIMEOUT_MS,
    async (res) => {
      if (!res.ok) {
        throw new Error(`commentary fetch failed: ${res.status}`);
      }
      const data = await res.json();
      return typeof data?.commentary === 'string' ? data.commentary : '';
    }
  );
}

export type AiMove = {
  setChairs: number[];
  chosenChair: number;
  reasoning?: string;
  isFallback: boolean;
};

export type AiMatchState = {
  selfScore: number;
  opponentScore: number;
  selfShocks: number;
  opponentShocks: number;
};

// AIの手を実APIから取得する（旧getAiMoveMock）。
// バックエンドに到達できない場合は無戦略の完全ランダムにフォールバックし、
// 選択したAIとは無関係な相手と対戦していることを呼び出し元がUIに示せるよう、
// isFallbackで区別できるようにする。
// matchStateはAI自身(player2)から見た視点で渡す。opponentHistoryは
// 対戦相手(人間)の観測済み行動履歴で、バックエンド側はai-nash以外は無視する。
export async function fetchAiMove(
  aiPlayerId: string,
  role: string,
  remainingChairs: number[],
  matchState?: AiMatchState,
  opponentHistory?: OpponentHistory
): Promise<AiMove> {
  try {
    const move = await fetchWithTimeout<AiMove | null>(
      `${getApiUrl()}/ai-move`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aiPlayerId,
          role,
          remainingChairs,
          ...matchState,
          ...(opponentHistory ? { opponentHistory } : {}),
        }),
      },
      API_TIMEOUT_MS,
      async (res) => (res.ok ? { ...(await res.json()), isFallback: false } : null)
    );
    if (move) return move;
  } catch (e) {
    console.warn('API call failed, fallback to mock', e);
  }

  // APIが呼べない場合はランダムに選ぶ。ゲームの椅子選択用で
  // セキュリティ非依存のためMath.random()を使用する。
  return {
    // eslint-disable-next-line sonarjs/pseudo-random
    setChairs: [remainingChairs[Math.floor(Math.random() * remainingChairs.length)]],
    // eslint-disable-next-line sonarjs/pseudo-random
    chosenChair: remainingChairs[Math.floor(Math.random() * remainingChairs.length)],
    isFallback: true,
  };
}

export type MatchesData = { matches: MatchRecord[]; degraded: boolean };
export type PlayersData = { players: Player[]; degraded: boolean };
export type LeaderboardData = { leaderboard: Player[]; degraded: boolean };

async function fetchList<T>(path: string, key: string): Promise<(T & { degraded: boolean }) | null> {
  return fetchWithTimeout(`${getApiUrl()}${path}`, {}, API_TIMEOUT_MS, async (res) => {
    if (!res.ok) return null;
    const data = await res.json();
    // 一覧でない値が返ると呼び出し側のmap等で落ちるため、空配列へ寄せる（issue #589）
    return { [key]: Array.isArray(data?.[key]) ? data[key] : [], degraded: data?.degraded === true } as T & {
      degraded: boolean;
    };
  });
}

export function fetchMatchesData(): Promise<MatchesData | null> {
  return fetchList<{ matches: MatchRecord[] }>('/get-matches', 'matches');
}

export function fetchPlayersData(): Promise<PlayersData | null> {
  return fetchList<{ players: Player[] }>('/get-players', 'players');
}

export function fetchLeaderboardData(): Promise<LeaderboardData | null> {
  return fetchList<{ leaderboard: Player[] }>('/get-leaderboard', 'leaderboard');
}

// 試合結果を保存し、AI側のレーティング変動（あれば）を返す。
// 失敗時は警告を出してnullを返す（ローカル保存は呼び出し側で行う）。
export async function saveMatchRecord(
  matchRecord: MatchRecord,
  parseRatingDiff = false
): Promise<{ aiRatingDiff?: number } | null> {
  try {
    return await fetchWithTimeout(
      `${getApiUrl()}/save-match`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(matchRecord),
      },
      SAVE_MATCH_TIMEOUT_MS,
      async (res) => {
        if (!res.ok) {
          console.warn(`Failed to save match result to API: ${res.status}`);
          return null;
        }
        if (!parseRatingDiff) return {};
        const data = await res.json();
        const aiRatingDiff = data?.match?.aiRatingDiff;
        return typeof aiRatingDiff === 'number' && Number.isFinite(aiRatingDiff) ? { aiRatingDiff } : {};
      }
    );
  } catch (e) {
    console.warn('Failed to save match result to API', e);
    return null;
  }
}
