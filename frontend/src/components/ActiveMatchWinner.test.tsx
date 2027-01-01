import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import type { MatchResult, Player } from '@/game/types';
import { HumanVsAiActiveMatch } from './HumanVsAiActiveMatch';
import { PvpActiveMatch } from './PvpActiveMatch';

const player = (playerId: string, name: string): Player => ({
  playerId, name, type: 'human', rating: 1500, winCount: 0, matchCount: 0,
});

const result = (mode: MatchResult['mode'], winner: string): MatchResult => ({
  matchId: `match-${mode}-test`,
  mode,
  player1: player('p1', '先手'),
  player2: player('p2', '岡野AI'),
  winner,
  ratingDiff: 0,
  scores: { p1: 1, p2: 2 },
  shocks: { p1: 0, p2: 0 },
  logs: [],
});

const board = { shockedChair: null, highlightedChair: null, tempNextState: null, loading: false };

describe('決着後の対戦画面の勝者表示', () => {
  afterEach(cleanup);

  it.each([
    ['draw', '引き分け'],
    ['human', 'あなた (人間)'],
    ['ai-okano', '岡野AI'],
  ])('人間対AIで勝者%sを「%s」と表示する', (winner, label) => {
    const { container } = render(
      <HumanVsAiActiveMatch
        {...board}
        isGameActive
        matchResult={result('human', winner)}
        error=""
        gameStep="IDLE"
        statusMessage=""
        commentary=""
        onBack={vi.fn()}
        onChairClick={vi.fn()}
        onConfirmTurn={vi.fn()}
      />
    );
    expect(container.querySelector('h3 + p')?.textContent).toBe(label);
  });

  it.each([
    ['draw', '引き分け'],
    ['p1', 'プレイヤー1'],
    ['p2', 'プレイヤー2'],
  ])('PVPで勝者%sを「%s」と表示する', (winner, label) => {
    const { container } = render(
      <PvpActiveMatch
        {...board}
        matchResult={result('pvp', winner)}
        pvpStage="LOBBY_START"
        pvpSetChair={null}
        pvpStatusMessage=""
        onBack={vi.fn()}
        onChairClick={vi.fn()}
        onConfirmNextPlayer={vi.fn()}
        onConfirmTurn={vi.fn()}
      />
    );
    expect(container.querySelector('h3 + p')?.textContent).toBe(label);
  });
});
