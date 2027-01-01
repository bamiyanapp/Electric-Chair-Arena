import { AI_DESCRIPTIONS } from '@/constants/aiDescriptions';
import type { Player } from '@/game/types';

export function HumanVsAiSetupPanel({
  players,
  player2Id,
  onPlayer2IdChange,
  loading,
  onStartMatch,
  onBack,
}: {
  players: Player[];
  player2Id: string;
  onPlayer2IdChange: (id: string) => void;
  loading: boolean;
  onStartMatch: () => void;
  onBack: () => void;
}) {
  return (
    <>
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-semibold">人間対AI モード</h2>
        <button onClick={onBack} className="text-gray-500 hover:underline">ロビーへ戻る</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">対戦相手 (AI)</label>
          <select
            value={player2Id}
            onChange={(e) => onPlayer2IdChange(e.target.value)}
            className="w-full border-gray-300 rounded-md shadow-sm focus:border-green-500 focus:ring-green-500 p-2 border"
          >
            {players.map(p => (
              <option key={p.playerId} value={p.playerId}>{p.name} (Rate: {p.rating})</option>
            ))}
          </select>
          {AI_DESCRIPTIONS[player2Id] && (
            <p className="text-xs text-gray-500 mt-2">{AI_DESCRIPTIONS[player2Id]}</p>
          )}
        </div>
      </div>

      <div className="mt-8 flex justify-center">
        <button
          onClick={onStartMatch}
          disabled={loading || !players.some(p => p.playerId === player2Id)}
          className="px-8 py-3 bg-green-600 text-white font-bold rounded-md hover:bg-green-700 disabled:opacity-50 transition-colors shadow-sm"
        >
          {loading ? '対戦準備中...' : '対戦開始'}
        </button>
      </div>
    </>
  );
}
