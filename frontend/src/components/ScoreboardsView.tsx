import type { MatchRecord, MatchResult, Player } from '@/game/types';
import { BackendUnavailableNotice } from './BackendUnavailableNotice';
import { BaseballScoreboard } from './BaseballScoreboard';

export function ScoreboardsView({
  matchesList,
  players,
  isBackendUnavailable,
  onBack,
}: {
  matchesList: MatchRecord[];
  players: Player[];
  isBackendUnavailable: boolean;
  onBack: () => void;
}) {
  return (
    <section className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-semibold">過去のスコアボード一覧</h2>
        <button onClick={onBack} className="text-gray-500 hover:underline">ロビーへ戻る</button>
      </div>
      {isBackendUnavailable && <BackendUnavailableNotice />}

      {matchesList.length === 0 ? (
        <p className="text-center text-gray-500 py-8">まだ試合がありません。</p>
      ) : (
        <div className="space-y-8">
          {matchesList.map(m => {
            // BaseballScoreboardコンポーネントのPropsに合わせるため、一部データをモックで補完
            // mode未保存の旧データのみ、matchIdの文字列prefixから推測する
            const mockMatchResult: MatchResult = {
              matchId: m.matchId,
              mode: m.mode ?? (m.matchId.startsWith('match-pvp-') ? 'pvp' : 'human'),
              player1: players.find(p => p.playerId === m.player1Id) || { playerId: m.player1Id, name: m.player1Id, type: '', rating: 0, winCount: 0, matchCount: 0 },
              player2: players.find(p => p.playerId === m.player2Id) || { playerId: m.player2Id, name: m.player2Id, type: '', rating: 0, winCount: 0, matchCount: 0 },
              winner: m.winnerId,
              ratingDiff: m.ratingDiff,
              scores: m.logs && m.logs.length > 0 ? (m.logs[m.logs.length - 1].scores || { p1: 0, p2: 0 }) : { p1: 0, p2: 0 },
              shocks: m.logs && m.logs.length > 0 ? (m.logs[m.logs.length - 1].shocks || { p1: 0, p2: 0 }) : { p1: 0, p2: 0 },
              logs: m.logs || []
            };

            const reasoningLogs = mockMatchResult.logs.filter(l => l.reasoning);

            return (
              <div key={m.matchId} className="border rounded-lg p-4 bg-gray-50 shadow-sm">
                <div className="text-sm text-gray-500 mb-2">Match ID: {m.matchId} | Date: {new Date(m.createdAt).toLocaleString()}</div>
                <BaseballScoreboard match={mockMatchResult} />
                {reasoningLogs.length > 0 && (
                  <div className="mt-3 space-y-1 text-xs text-gray-600 text-left">
                    {reasoningLogs.map(l => (
                      <p key={l.turn}><span className="font-bold">Turn {l.turn}:</span> {l.reasoning}</p>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
