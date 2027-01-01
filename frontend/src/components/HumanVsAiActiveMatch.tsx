import { GAME_RULES } from '@/constants/rules';
import { getCurrentRemainingChairs } from '@/game/engine';
import type { GameStep, MatchResult, TempNextState } from '@/game/types';
import { BaseballScoreboard } from './BaseballScoreboard';
import { ChairBoard } from './ChairBoard';

// 人間対AIモードの勝者表示名を解決する。
function getHumanVsAiWinnerLabel(winner: string, player2Name: string): string {
  if (winner === 'draw') return '引き分け';
  if (winner === 'human') return 'あなた (人間)';
  return player2Name;
}

// gameStepがIDLEの間のステータスメッセージ。手番（仕掛け側/選ぶ側）に応じて
// 説明文を出し分ける。
function getIdleStatusMessage(matchResult: MatchResult): string {
  const turn = matchResult.logs.length + 1;
  return turn % 2 !== 0
    ? 'あなたの番です: 電流を仕掛ける椅子を選んでください (AIが座る椅子を選びます)'
    : 'あなたの番です: 安全だと思う椅子を選んで座ってください (AIが電流を仕掛けました)';
}

export function HumanVsAiActiveMatch({
  isGameActive,
  matchResult,
  error,
  gameStep,
  shockedChair,
  highlightedChair,
  tempNextState,
  statusMessage,
  commentary,
  loading,
  onBack,
  onChairClick,
  onConfirmTurn,
}: {
  isGameActive: boolean;
  matchResult: MatchResult;
  error: string;
  gameStep: GameStep;
  shockedChair: number | null;
  highlightedChair: number | null;
  tempNextState: TempNextState | null;
  statusMessage: string;
  commentary: string;
  loading: boolean;
  onBack: () => void;
  onChairClick: (chair: number) => void;
  onConfirmTurn: () => void;
}) {
  return (
    <div className={!isGameActive ? "mt-8 border-t pt-8" : ""}>
      {error && (
        <div role="status" aria-live="polite" className="mb-4 text-center text-sm font-bold text-amber-900 bg-amber-100 border border-amber-300 rounded-lg py-2 px-3">
          ⚠️ {error}
        </div>
      )}
      <div className="mb-6">
        <BaseballScoreboard match={matchResult} />
      </div>

      {matchResult.winner && gameStep === 'IDLE' ? (
        <div className="text-center p-6 bg-gradient-to-r from-green-50 to-emerald-50 rounded-xl mb-6 border border-green-100">
          <h3 className="text-3xl font-black text-emerald-900 mb-2">
            {matchResult.winner === 'draw' ? 'DRAW' : 'WINNER'}
          </h3>
          <p className="text-2xl font-bold text-green-700">
            {getHumanVsAiWinnerLabel(matchResult.winner, matchResult.player2.name)}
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
              (あなた: あと{Math.max(0, GAME_RULES.WINNING_SCORE - matchResult.scores.p1)}点)
            </span>
          </div>

          <ChairBoard
            remainingChairs={getCurrentRemainingChairs(matchResult)}
            logs={matchResult.logs}
            shockedChair={shockedChair}
            highlightedChair={highlightedChair}
            getExtraStatus={(chair) => {
              if (gameStep === 'SHOW_RESULT' && tempNextState?.aiSetChairs?.includes(chair)) return 'AI_TRAP_REVEALED';
              if (gameStep === 'AI_THINKING' && highlightedChair === chair) return 'TRAP_SET';
              return null;
            }}
            isDisabled={(_chair, isAvailable) => !isAvailable || gameStep !== 'IDLE' || loading}
            onChairClick={onChairClick}
            overlay={
              gameStep === 'SHOW_RESULT' && tempNextState && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-white/15 backdrop-blur-[0.5px] rounded-full animate-fade-in">
                  <button
                    onClick={onConfirmTurn}
                    className="px-6 py-3 bg-yellow-500 hover:bg-yellow-600 text-slate-950 font-black rounded-lg shadow-xl transition-all scale-110 hover:scale-125 active:scale-95"
                  >
                    {tempNextState.winner ? '最終結果を見る' : '次のターンへ'}
                  </button>
                </div>
              )
            }
          />

          {/* ゲームステータスメッセージ */}
          <div className="min-h-[70px] flex items-center justify-center mb-4 mt-6">
            <p aria-live="polite" className={`text-lg font-bold text-gray-800 bg-white p-3 rounded-lg shadow-sm border border-green-100 transition-all ${
              gameStep !== 'IDLE' ? 'scale-105 border-yellow-400 bg-yellow-50 animate-pulse motion-reduce:animate-none' : ''
            }`}>
              {gameStep === 'IDLE' ? getIdleStatusMessage(matchResult) : statusMessage}
            </p>
          </div>

          {/* AIの心の声(reasoning)。仕掛け側の分もこの時点では既に本人の選択が
              確定した後のため、事前に見せてしまうネタバレにはならない。 */}
          {gameStep === 'SHOW_RESULT' && tempNextState?.newLog.reasoning && (
            <div aria-live="polite" className="max-w-2xl mx-auto mb-4 bg-white border-2 border-purple-200 text-gray-800 p-4 rounded-xl shadow-sm text-sm sm:text-base animate-fade-in text-left">
              <span className="font-bold text-purple-700">🗯️ {matchResult.player2.name}: </span>
              {tempNextState.newLog.reasoning}
            </div>
          )}

          {/* 実況エリア */}
          {commentary && (
            <div aria-live="polite" className="max-w-2xl mx-auto mb-4 bg-slate-900 border-2 border-slate-700 text-green-400 p-4 rounded-xl shadow-lg font-mono text-sm sm:text-base animate-fade-in text-left">
              {commentary}
            </div>
          )}
        </div>
      )}

      {/* 戻るリンクを最下部に移動 */}
      <div className="mt-8 text-center border-t pt-4">
        <button onClick={onBack} className="text-gray-500 hover:underline">
          ロビーへ戻る
        </button>
      </div>
    </div>
  );
}
