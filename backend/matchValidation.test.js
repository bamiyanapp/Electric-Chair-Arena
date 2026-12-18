import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const requireFromHere = createRequire(import.meta.url);
const { validateSaveMatchRequest } = requireFromHere('./matchValidation.js');

const isPseudo = (id) => ['human', 'p1', 'p2'].includes(id);

describe('validateSaveMatchRequest (issue #528)', () => {
  it('accepts a minimal valid PvP body', () => {
    expect(validateSaveMatchRequest({
      matchId: 'match-1', player1Id: 'p1', player2Id: 'p2', winnerId: 'p1',
    }, isPseudo)).toBeUndefined();
  });

  it('rejects missing fields, unknown winner, and invalid mode', () => {
    expect(validateSaveMatchRequest({ player1Id: 'p1' }, isPseudo)).toContain('Missing parameters');
    expect(validateSaveMatchRequest({
      matchId: 'm', player1Id: 'p1', player2Id: 'p2', winnerId: 'ai-okano',
    }, isPseudo)).toContain('winnerId');
    expect(validateSaveMatchRequest({
      matchId: 'm', player1Id: 'p1', player2Id: 'p2', winnerId: 'p1', mode: 'invalid',
    }, isPseudo)).toContain('mode');
  });

  it('requires logs for rating-affecting human matches', () => {
    expect(validateSaveMatchRequest({
      matchId: 'm', player1Id: 'human', player2Id: 'ai-okano', winnerId: 'human',
    }, isPseudo)).toContain('logs are required');
  });
});

const { validateAiMoveRequest } = requireFromHere('./matchValidation.js');

describe('validateAiMoveRequest (issue #528)', () => {
  it('accepts a minimal valid body and a full body with opponent history', () => {
    expect(validateAiMoveRequest({
      aiPlayerId: 'ai-okano', role: 'set', remainingChairs: [1, 2, 3],
    })).toBeUndefined();
    expect(validateAiMoveRequest({
      aiPlayerId: 'ai-okano', role: 'choose', remainingChairs: [1, 2, 3],
      selfScore: 10, opponentScore: 5, selfShocks: 1, opponentShocks: 0,
      opponentHistory: {
        setterActions: [{ chosenChair: 2, availableChairs: [1, 2, 3] }],
        chooserActions: [],
      },
    })).toBeUndefined();
  });

  it('rejects missing parameters, invalid chairs/role, and invalid state', () => {
    expect(validateAiMoveRequest({ role: 'set' })).toContain('Missing parameters');
    expect(validateAiMoveRequest({
      aiPlayerId: 'ai-okano', role: 'set', remainingChairs: [],
    })).toContain('remainingChairs');
    expect(validateAiMoveRequest({
      aiPlayerId: 'ai-okano', role: 'invalid', remainingChairs: [1],
    })).toContain('role');
    expect(validateAiMoveRequest({
      aiPlayerId: 'ai-okano', role: 'set', remainingChairs: [1], selfScore: -1,
    })).toContain('non-negative integers');
  });

  it('rejects malformed opponent history', () => {
    expect(validateAiMoveRequest({
      aiPlayerId: 'ai-okano', role: 'set', remainingChairs: [1],
      opponentHistory: { setterActions: [{ chosenChair: 9, availableChairs: [1, 2] }] },
    })).toContain('opponentHistory');
    expect(validateAiMoveRequest({
      aiPlayerId: 'ai-okano', role: 'set', remainingChairs: [1],
      opponentHistory: [],
    })).toContain('opponentHistory');
  });
});
