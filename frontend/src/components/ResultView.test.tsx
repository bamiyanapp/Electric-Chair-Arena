import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import type { MatchResult, Player } from '@/game/types';
import { ResultView } from './ResultView';

const player = (playerId: string, name: string): Player => ({
  playerId, name, type: 'human', rating: 1500, winCount: 0, matchCount: 0,
});

const result = (winner: string): MatchResult => ({
  matchId: 'match-human-test',
  mode: 'human',
  player1: player('human', '先手'),
  player2: player('ai-okano', '岡野AI'),
  winner,
  ratingDiff: 0,
  scores: { p1: 1, p2: 2 },
  shocks: { p1: 0, p2: 0 },
  logs: [],
});

describe('ResultView', () => {
  afterEach(cleanup);

  it.each([
    ['draw', '引き分け'],
    ['human', 'あなた (人間)'],
    ['p1', 'プレイヤー1'],
    ['p2', 'プレイヤー2'],
    ['ai-okano', '岡野AI'],
  ])('勝者%sを「%s」と表示する', (winner, label) => {
    const { container } = render(
      <ResultView
        matchResult={result(winner)}
        players={[player('ai-okano', '岡野AI')]}
        aiRatingChange={null}
        onRematch={vi.fn()}
        onBack={vi.fn()}
      />
    );
    expect(container.querySelector('h3 + p')?.textContent).toBe(label);
    expect(screen.getByText(winner === 'draw' ? 'DRAW' : 'WINNER')).toBeDefined();
  });
});
