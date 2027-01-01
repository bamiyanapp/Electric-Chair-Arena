import { AI_DESCRIPTIONS } from '@/constants/aiDescriptions';
import type { Player } from '@/game/types';
import { BackendUnavailableNotice } from './BackendUnavailableNotice';

export function LobbyView({
  players,
  isBackendUnavailable,
  onShowRules,
  onStartHumanVsAi,
  onStartPvp,
  onShowLeaderboard,
  onShowScoreboards,
}: {
  players: Player[];
  isBackendUnavailable: boolean;
  onShowRules: () => void;
  onStartHumanVsAi: () => void;
  onStartPvp: () => void;
  onShowLeaderboard: () => void;
  onShowScoreboards: () => void;
}) {
  return (
    <div className="space-y-6">
      {isBackendUnavailable && <BackendUnavailableNotice />}
      <div className="text-center">
        <button onClick={onShowRules} className="text-sm text-blue-600 hover:underline font-medium">📖 ルール説明</button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button onClick={onStartHumanVsAi} className="p-6 bg-green-600 text-white rounded-xl shadow hover:bg-green-700 transition">
          <h3 className="text-xl font-bold mb-2">人間対AI</h3>
          <p className="text-sm opacity-90">あなたがAIと対戦します</p>
        </button>
        <button onClick={onStartPvp} className="p-6 bg-orange-600 text-white rounded-xl shadow hover:bg-orange-700 transition">
          <h3 className="text-xl font-bold mb-2">人対人 (ローカル)</h3>
          <p className="text-sm opacity-90">1台のデバイスで交互に操作して2人対戦を行います</p>
        </button>
        <button onClick={onShowLeaderboard} className="p-6 bg-purple-600 text-white rounded-xl shadow hover:bg-purple-700 transition">
          <h3 className="text-xl font-bold mb-2">ランキング</h3>
          <p className="text-sm opacity-90">AIプレイヤーのレーティングランキング</p>
        </button>
        <button onClick={onShowScoreboards} className="p-6 bg-blue-600 text-white rounded-xl shadow hover:bg-blue-700 transition">
          <h3 className="text-xl font-bold mb-2">過去のスコアボード一覧</h3>
          <p className="text-sm opacity-90">これまでの対戦履歴とスコアボードを確認します</p>
        </button>
      </div>

      <section className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
        <h2 className="text-2xl font-semibold mb-4">登録プレイヤー一覧</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {players.map(p => (
            <div key={p.playerId} className="p-4 border rounded-lg bg-gray-50">
              <div className="font-bold">{p.name}</div>
              <div className="text-sm text-gray-600">Type: {p.type}</div>
              <div className="text-sm text-gray-600">Rate: {p.rating}</div>
              {AI_DESCRIPTIONS[p.playerId] && (
                <div className="text-xs text-gray-500 mt-1">{AI_DESCRIPTIONS[p.playerId]}</div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
