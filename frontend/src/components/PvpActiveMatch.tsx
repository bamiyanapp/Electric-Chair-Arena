import { GAME_RULES } from '@/constants/rules';
import { getCurrentRemainingChairs } from '@/game/engine';
import type { MatchResult, PvpStage, TempNextState } from '@/game/types';
import { BaseballScoreboard } from './BaseballScoreboard';
import { ChairBoard } from './ChairBoard';

// PVPモードの勝者表示名を解決する。
function getPvpWinnerLabel(winner: string): string {
  if (winner === 'draw') return '引き分け';
  if (winner === 'p1') return 'プレイヤー1';
  return 'プレイヤー2';
}

export function PvpActiveMatch({
  matchResult,
  loading,
  pvpStage,
  pvpSetChair,
  shockedChair,
  highlightedChair,
  tempNextState,
  pvpStatusMessage,
  onBack,
  onChairClick,
  onConfirmNextPlayer,
  onConfirmTurn,
}: {
  matchResult: MatchResult;
  loading: boolean;
  pvpStage: PvpStage;
  pvpSetChair: number | null;
  shockedChair: number | null;
  highlightedChair: number | null;
  tempNextState: TempNextState | null;
  pvpStatusMessage: string;
  onBack: () => void;
  onChairClick: (chair: number) => void;
  onConfirmNextPlayer: () => void;
  onConfirmTurn: () => void;
}) {
  return (
    <div className="">
      <div className="mb-6">
        <BaseballScoreboard match={matchResult} />
      </div>

      {matchResult.winner && (pvpStage === 'SHOW_RESULT' || pvpStage === 'LOBBY_START') ? (
        <div className="text-center p-6 bg-gradient-to-r from-orange-50 to-amber-50 rounded-xl mb-6 border border-orange-100">
          <h3 className="text-3xl font-black text-amber-900 mb-2">
            {matchResult.winner === 'draw' ? 'DRAW' : 'WINNER'}
          </h3>
          <p className="text-2xl font-bold text-orange-700">
            {getPvpWinnerLabel(matchResult.winner)}
          </p>
        </div>
      ) : (
        <div className="text-center">
          <div className="mb-4">
            <span className="text-sm bg-blue-100 text-blue-800 px-3 py-1 rounded-full font-bold mr-2">
              第 {Math.ceil((matchResult.logs.length + 1) / 2)} イニング / ターン {matchResult.logs.length + 1}
            </span>
            <span className="text-xs text-gray-500">
              {GAME_RULES.WINNING_SCORE}点先取 / 感電{GAME_RULES.MAX_SHOCKS}回で敗北
              (P1あと{Math.max(0, GAME_RULES.WINNING_SCORE - matchResult.scores.p1)}点 / P2あと{Math.max(0, GAME_RULES.WINNING_SCORE - matchResult.scores.p2)}点)
            </span>
          </div>

          <ChairBoard
            remainingChairs={getCurrentRemainingChairs(matchResult)}
            logs={matchResult.logs}
            shockedChair={shockedChair}
            highlightedChair={highlightedChair}
            getExtraStatus={(chair) => {
              if (pvpStage === 'SHOW_RESULT' && pvpSetChair === chair) return 'AI_TRAP_REVEALED';
              return null;
            }}
            isDisabled={(_chair, isAvailable) => !isAvailable || loading || (pvpStage !== 'LOBBY_START' && pvpStage !== 'CHOOSING_CHAIR')}
            onChairClick={onChairClick}
            overlay={
              <>
                {pvpStage === 'CONFIRM_NEXT_PLAYER' && (
                  <div className="absolute inset-0 z-30 flex items-center justify-center bg-white/80 backdrop-blur-sm rounded-full animate-fade-in">
                    <button
                      onClick={onConfirmNextPlayer}
                      className="px-6 py-3 bg-blue-500 hover:bg-blue-600 text-white font-black rounded-lg shadow-xl transition-all scale-110 hover:scale-125 active:scale-95"
                    >
                      準備完了 (画面を渡しました)
                    </button>
                  </div>
                )}

                {pvpStage === 'SHOW_RESULT' && tempNextState && (
                  <div className="absolute inset-0 z-30 flex items-center justify-center bg-white/40 backdrop-blur-sm rounded-full animate-fade-in">
                    <button
                      onClick={onConfirmTurn}
                      className="px-6 py-3 bg-yellow-500 hover:bg-yellow-600 text-slate-950 font-black rounded-lg shadow-xl transition-all scale-110 hover:scale-125 active:scale-95"
                    >
                      {tempNextState.winner ? '最終結果を見る' : '次のターンへ'}
                    </button>
                  </div>
                )}
              </>
            }
          />

          <div className="min-h-[70px] flex items-center justify-center mb-4 mt-6">
            <p aria-live="polite" className={`text-lg font-bold text-gray-800 bg-white p-3 rounded-lg shadow-sm border border-orange-100 transition-all ${
              pvpStage !== 'LOBBY_START' && pvpStage !== 'CHOOSING_CHAIR' ? 'scale-105 border-yellow-400 bg-yellow-50 animate-pulse motion-reduce:animate-none' : ''
            }`}>
              {pvpStatusMessage}
            </p>
          </div>

        </div>
      )}

      <div className="mt-8 text-center border-t pt-4">
        <button onClick={onBack} className="text-gray-500 hover:underline">
          ロビーへ戻る
        </button>
      </div>
    </div>
  );
}
