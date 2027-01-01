import type { Player } from '@/game/types';
import { BackendUnavailableNotice } from './BackendUnavailableNotice';

export function LeaderboardView({ leaderboard, isBackendUnavailable, onBack }: { leaderboard: Player[]; isBackendUnavailable: boolean; onBack: () => void }) {
  return (
    <section className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-semibold">リーダーボード</h2>
        <button onClick={onBack} className="text-gray-500 hover:underline">ロビーへ戻る</button>
      </div>
      {isBackendUnavailable && <BackendUnavailableNotice />}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-100 text-gray-700">
              <th className="p-3 border-b font-medium">Rank</th>
              <th className="p-3 border-b font-medium">Player</th>
              <th className="p-3 border-b font-medium">Type</th>
              <th className="p-3 border-b font-medium">Rating</th>
              <th className="p-3 border-b font-medium">Win / Match</th>
            </tr>
          </thead>
          <tbody>
            {leaderboard.map((p, index) => (
              <tr key={p.playerId} className="hover:bg-gray-50">
                <td className="p-3 border-b">{index + 1}</td>
                <td className="p-3 border-b font-bold">{p.name}</td>
                <td className="p-3 border-b text-gray-600">{p.type}</td>
                <td className="p-3 border-b font-bold text-blue-600">{p.rating}</td>
                <td className="p-3 border-b text-gray-600">{p.winCount} / {p.matchCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
