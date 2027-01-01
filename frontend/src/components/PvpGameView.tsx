import type { MatchResult, PvpStage, TempNextState } from '@/game/types';
import { PvpActiveMatch } from './PvpActiveMatch';
import { PvpStartPanel } from './PvpStartPanel';

export function PvpGameView({
  matchResult,
  loading,
  pvpStage,
  pvpSetChair,
  shockedChair,
  highlightedChair,
  tempNextState,
  pvpStatusMessage,
  onBack,
  onStartPvp,
  onChairClick,
  onConfirmNextPlayer,
  onConfirmTurn,
}: {
  matchResult: MatchResult | null;
  loading: boolean;
  pvpStage: PvpStage;
  pvpSetChair: number | null;
  shockedChair: number | null;
  highlightedChair: number | null;
  tempNextState: TempNextState | null;
  pvpStatusMessage: string;
  onBack: () => void;
  onStartPvp: () => void;
  onChairClick: (chair: number) => void;
  onConfirmNextPlayer: () => void;
  onConfirmTurn: () => void;
}) {
  return (
    <section className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
      {(!matchResult || matchResult.mode !== 'pvp') && (
        <PvpStartPanel loading={loading} onBack={onBack} onStartPvp={onStartPvp} />
      )}

      {matchResult && matchResult.mode === 'pvp' && (
        <PvpActiveMatch
          matchResult={matchResult}
          loading={loading}
          pvpStage={pvpStage}
          pvpSetChair={pvpSetChair}
          shockedChair={shockedChair}
          highlightedChair={highlightedChair}
          tempNextState={tempNextState}
          pvpStatusMessage={pvpStatusMessage}
          onBack={onBack}
          onChairClick={onChairClick}
          onConfirmNextPlayer={onConfirmNextPlayer}
          onConfirmTurn={onConfirmTurn}
        />
      )}
    </section>
  );
}
