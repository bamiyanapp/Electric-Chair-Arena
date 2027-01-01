import type { MatchResult } from '@/game/types';

export function BaseballScoreboard({ match }: { match: MatchResult }) {
  const maxInnings = Math.max(1, Math.ceil((match.logs.length + 1) / 2));
  const innings = Array.from({ length: maxInnings }, (_, i) => i + 1);

  const getScoreForTurn = (turnNum: number) => {
    const log = match.logs.find((l) => l.turn === turnNum);
    if (!log) return '-';
    if (log.isShocked) return '⚡';
    return String(log.chosenChair);
  };

  return (
    <div className="w-full overflow-x-auto my-6 bg-slate-950 text-white rounded-lg p-4 shadow-lg border-4 border-slate-800 font-mono">
      <div className="text-center text-yellow-400 font-bold mb-3 tracking-wider text-xs sm:text-sm">★ ELECTRIC ARENA SCOREBOARD ★</div>
      <table className="w-full text-center border-collapse text-xs sm:text-sm">
        <thead>
          <tr className="border-b border-slate-800 text-slate-400">
            <th className="text-left p-2 font-bold w-24">TEAM</th>
            {innings.map(i => (
              <th key={i} className="p-2 w-8 font-bold">{i}</th>
            ))}
            <th className="p-2 w-10 font-bold text-yellow-400">R</th>
            <th className="p-2 w-10 font-bold text-red-500">S</th>
          </tr>
        </thead>
        <tbody>
          {/* プレイヤー2（先攻・表）：奇数ターン */}
          <tr className="border-b border-slate-900">
            <td className="text-left p-2 font-bold text-blue-400 truncate max-w-[96px]">{match.player2.name}</td>
            {innings.map(i => {
              const turnNum = (i - 1) * 2 + 1;
              return (
                <td key={i} className="p-2 font-bold text-blue-300" style={{ minWidth: '1.5rem' }}>{getScoreForTurn(turnNum)}</td>
              );
            })}
            <td className="p-2 font-black text-base sm:text-lg text-yellow-400">{match.scores.p2}</td>
            <td className="p-2 font-black text-base sm:text-lg text-red-500">{match.shocks.p2}</td>
          </tr>
          {/* プレイヤー1（後攻・裏）：偶数ターン */}
          <tr>
            <td className="text-left p-2 font-bold text-green-400 truncate max-w-[96px]">{match.player1.name}</td>
            {innings.map(i => {
              const turnNum = (i - 1) * 2 + 2;
              return (
                <td key={i} className="p-2 font-bold text-green-300" style={{ minWidth: '1.5rem' }}>{getScoreForTurn(turnNum)}</td>
              );
            })}
            <td className="p-2 font-black text-base sm:text-lg text-yellow-400">{match.scores.p1}</td>
            <td className="p-2 font-black text-base sm:text-lg text-red-500">{match.shocks.p1}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
