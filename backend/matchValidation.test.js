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
