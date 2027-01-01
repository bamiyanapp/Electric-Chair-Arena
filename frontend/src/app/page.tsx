'use client';

import React, { useState, Suspense } from 'react';
import { AppHeader } from '@/components/AppHeader';
import { HumanVsAiGameView } from '@/components/HumanVsAiGameView';
import { LeaderboardView } from '@/components/LeaderboardView';
import { LeaveConfirmModal } from '@/components/LeaveConfirmModal';
import { LobbyView } from '@/components/LobbyView';
import { MuteToggleButton } from '@/components/MuteToggleButton';
import { PvpGameView } from '@/components/PvpGameView';
import { ResultView } from '@/components/ResultView';
import { ResumeMatchModal } from '@/components/ResumeMatchModal';
import { RulesModal } from '@/components/RulesModal';
import { ScoreboardsView } from '@/components/ScoreboardsView';
import { useActiveMatchPersistence } from '@/hooks/useActiveMatchPersistence';
import { useArenaData } from '@/hooks/useArenaData';
import { useHumanMatch } from '@/hooks/useHumanMatch';
import { useLeaveGuard } from '@/hooks/useLeaveGuard';
import { useMatchSession } from '@/hooks/useMatchSession';
import { usePvpMatch } from '@/hooks/usePvpMatch';
import { useSound } from '@/hooks/useSound';
import { useSyncedView } from '@/hooks/useSyncedView';

export function HomeContent() {
  const { currentView, setCurrentView, matchTokenRef } = useSyncedView();
  const session = useMatchSession();
  const { matchResult, setMatchResult, loading, aiRatingChange, board } = session;
  const { resumableMatch, consumeResumableMatch, discardResumableMatch } =
    useActiveMatchPersistence(matchResult);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const { isMuted, toggleMute, playSound } = useSound();
  const data = useArenaData();
  const deps = { session, matchTokenRef, playSound, setCurrentView };
  const human = useHumanMatch(deps, data.players);
  const pvp = usePvpMatch(deps);
  const { isGameActive, showLeaveConfirm, requestLeave, leaveToLobby, cancelLeave } =
    useLeaveGuard({ currentView, matchResult, setMatchResult, setCurrentView });

  const handleResumeMatch = () => {
    const resumedMatch = consumeResumableMatch();
    if (!resumedMatch) return;
    setMatchResult(resumedMatch);
    setCurrentView(resumedMatch.mode === 'pvp' ? 'PVP_GAME' : 'GAME');
    if (resumedMatch.mode === 'pvp') {
      pvp.resumePvpMatch(resumedMatch);
    } else {
      human.resumeHumanMatch();
    }
    board.resetBoard();
  };

  const renderCurrentView = () => {
    switch (currentView) {
      case 'LOBBY':
        return (
          <LobbyView
            players={data.players}
            isBackendUnavailable={data.isBackendUnavailable}
            onShowRules={() => setShowRulesModal(true)}
            onStartHumanVsAi={() => setCurrentView('GAME')}
            onStartPvp={() => setCurrentView('PVP_GAME')}
            onShowLeaderboard={() => { data.fetchLeaderboard(); setCurrentView('LEADERBOARD'); }}
            onShowScoreboards={() => { data.fetchMatches(); setCurrentView('SCOREBOARDS'); }}
          />
        );
      case 'RESULT':
        return matchResult && (
          <ResultView
            matchResult={matchResult}
            players={data.players}
            aiRatingChange={aiRatingChange}
            onRematch={human.startHumanMatch}
            onBack={requestLeave}
          />
        );
      case 'LEADERBOARD':
        return <LeaderboardView leaderboard={data.leaderboard} isBackendUnavailable={data.isBackendUnavailable} onBack={requestLeave} />;
      case 'SCOREBOARDS':
        return <ScoreboardsView matchesList={data.matchesList} players={data.players} isBackendUnavailable={data.isBackendUnavailable} onBack={requestLeave} />;
      case 'PVP_GAME':
        return (
          <PvpGameView
            matchResult={matchResult}
            loading={loading}
            pvpStage={pvp.pvpStage}
            pvpSetChair={pvp.pvpSetChair}
            shockedChair={board.shockedChair}
            highlightedChair={board.highlightedChair}
            tempNextState={board.tempNextState}
            pvpStatusMessage={pvp.pvpStatusMessage}
            onBack={requestLeave}
            onStartPvp={pvp.startPvpMatch}
            onChairClick={pvp.clickPvpChair}
            onConfirmNextPlayer={pvp.confirmNextPlayer}
            onConfirmTurn={pvp.confirmPvpTurn}
          />
        );
      case 'GAME':
        return (
          <HumanVsAiGameView
            isGameActive={isGameActive}
            matchResult={matchResult}
            players={data.players}
            player2Id={data.player2Id}
            onPlayer2IdChange={data.setPlayer2Id}
            loading={loading}
            onStartMatch={() => human.startHumanMatch(data.player2Id)}
            error={human.error}
            gameStep={human.gameStep}
            shockedChair={board.shockedChair}
            highlightedChair={board.highlightedChair}
            tempNextState={board.tempNextState}
            statusMessage={human.statusMessage}
            commentary={board.commentary}
            onBack={requestLeave}
            onChairClick={human.clickGameChair}
            onConfirmTurn={human.confirmGameTurn}
          />
        );
      default:
        return null;
    }
  };

  return (
    <main className="min-h-screen p-4 sm:p-8 bg-gray-50 text-gray-900 font-sans">
      {resumableMatch && <ResumeMatchModal onResume={handleResumeMatch} onDiscard={discardResumableMatch} />}
      {showRulesModal && <RulesModal onClose={() => setShowRulesModal(false)} />}
      {showLeaveConfirm && <LeaveConfirmModal onLeave={leaveToLobby} onCancel={cancelLeave} />}
      <MuteToggleButton isMuted={isMuted} onToggle={toggleMute} />
      <div className="max-w-4xl mx-auto space-y-4 sm:space-y-8">
        {/* 対戦中・対戦結果が表示されている間（対戦開始後）はヘッダーをカットする */}
        {!isGameActive && <AppHeader onClick={requestLeave} />}

        {renderCurrentView()}

      </div>
    </main>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<div className="min-h-screen p-8 flex justify-center items-center">Loading...</div>}>
      <HomeContent />
    </Suspense>
  );
}
