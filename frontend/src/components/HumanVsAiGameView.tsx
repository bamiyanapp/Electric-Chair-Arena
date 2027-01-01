import type { GameStep, MatchResult, Player, TempNextState } from '@/game/types';
import { HumanVsAiActiveMatch } from './HumanVsAiActiveMatch';
import { HumanVsAiSetupPanel } from './HumanVsAiSetupPanel';

export function HumanVsAiGameView({
  isGameActive,
  matchResult,
  players,
  player2Id,
  onPlayer2IdChange,
  loading,
  onStartMatch,
  error,
  gameStep,
  shockedChair,
  highlightedChair,
  tempNextState,
  statusMessage,
  commentary,
  onBack,
  onChairClick,
  onConfirmTurn,
}: {
  isGameActive: boolean;
  matchResult: MatchResult | null;
  players: Player[];
  player2Id: string;
  onPlayer2IdChange: (id: string) => void;
  loading: boolean;
  onStartMatch: () => void;
  error: string;
  gameStep: GameStep;
  shockedChair: number | null;
  highlightedChair: number | null;
  tempNextState: TempNextState | null;
  statusMessage: string;
  commentary: string;
  onBack: () => void;
  onChairClick: (chair: number) => void;
  onConfirmTurn: () => void;
}) {
  return (
    <section className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
      {/* ゲームアクティブでないときだけ表示する要素 */}
      {!isGameActive && (
        <HumanVsAiSetupPanel
          players={players}
          player2Id={player2Id}
          onPlayer2IdChange={onPlayer2IdChange}
          loading={loading}
          onStartMatch={onStartMatch}
          onBack={onBack}
        />
      )}

      {matchResult && matchResult.mode === 'human' && (
        <HumanVsAiActiveMatch
          isGameActive={isGameActive}
          matchResult={matchResult}
          error={error}
          gameStep={gameStep}
          shockedChair={shockedChair}
          highlightedChair={highlightedChair}
          tempNextState={tempNextState}
          statusMessage={statusMessage}
          commentary={commentary}
          loading={loading}
          onBack={onBack}
          onChairClick={onChairClick}
          onConfirmTurn={onConfirmTurn}
        />
      )}
    </section>
  );
}
