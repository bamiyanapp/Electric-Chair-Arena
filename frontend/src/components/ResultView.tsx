import type { MatchResult, Player } from '@/game/types';
import { BaseballScoreboard } from './BaseballScoreboard';

// 対戦結果画面（人間対AI）の勝者表示名を解決する。
function getResultWinnerLabel(winner: string, players: Player[]): string | undefined {
  if (winner === 'draw') return '引き分け';
  if (winner === 'human') return 'あなた (人間)';
  if (winner === 'p1') return 'プレイヤー1';
  if (winner === 'p2') return 'プレイヤー2';
  return players.find(p => p.playerId === winner)?.name;
}

export function ResultView({
  matchResult,
  players,
  aiRatingChange,
  onRematch,
  onBack,
}: {
  matchResult: MatchResult;
  players: Player[];
  aiRatingChange: { before: number; diff: number } | null;
  onRematch: (opponentId: string) => void;
  onBack: () => void;
}) {
  return (
    <section className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-semibold">対戦結果</h2>
        <button onClick={onBack} className="text-blue-600 hover:underline font-medium">ロビーへ戻る</button>
      </div>

      <div className="p-6 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl mb-6 border border-blue-100 text-center">
        <h3 className="text-3xl font-black text-indigo-900 mb-2">
          {matchResult.winner === 'draw' ? 'DRAW' : 'WINNER'}
        </h3>
        <p className="text-2xl font-bold text-blue-700">
          {getResultWinnerLabel(matchResult.winner, players)}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 text-center mb-8">
        <div className="p-4 border rounded-lg bg-gray-50">
          <div className="font-bold text-lg mb-2">{matchResult.player1.name}</div>
          <div className="text-2xl font-bold text-gray-800">{matchResult.scores.p1} pt</div>
          <div className="text-sm text-gray-500 mt-1">Shocks: {matchResult.shocks.p1}</div>
        </div>
        <div className="p-4 border rounded-lg bg-gray-50">
          <div className="font-bold text-lg mb-2">{matchResult.player2.name}</div>
          <div className="text-2xl font-bold text-gray-800">{matchResult.scores.p2} pt</div>
          <div className="text-sm text-gray-500 mt-1">Shocks: {matchResult.shocks.p2}</div>
        </div>
      </div>

      {matchResult.mode === 'human' && aiRatingChange && (
        <div className="text-center mb-8 text-sm text-gray-600">
          {matchResult.player2.name}のレーティング: {aiRatingChange.before} → {aiRatingChange.before + aiRatingChange.diff}
          {' '}({aiRatingChange.diff >= 0 ? '+' : ''}{aiRatingChange.diff})
        </div>
      )}

      <BaseballScoreboard match={matchResult} />

      <div className="flex flex-col sm:flex-row gap-3 justify-center mt-8">
        {matchResult.mode === 'human' && (
          <button
            onClick={() => onRematch(matchResult.player2.playerId)}
            className="px-6 py-3 bg-green-600 text-white font-bold rounded-md hover:bg-green-700 transition-colors shadow-sm"
          >
            同じ相手と再戦
          </button>
        )}
        <button
          onClick={onBack}
          className="px-6 py-3 bg-gray-200 text-gray-700 font-bold rounded-md hover:bg-gray-300 transition-colors"
        >
          ロビーへ戻る
        </button>
      </div>
    </section>
  );
}
