import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createRequire } from 'module';
import Module from 'module';

// repository.jsのDynamoDB読み取りと初期データへのフォールバック
// （issue #528で抽出、#589の品質強化）。CJSのrequireで読み込まれる
// dynamoClient.jsは、commentary.test.jsと同様にrequireキャッシュへ
// モックを差し込んで制御する。
const requireFromHere = createRequire(import.meta.url);
const dynamoClientPath = requireFromHere.resolve('./dynamoClient.js');
let sendMock = vi.fn(async () => ({}));
const fakeDynamoClientModule = new Module(dynamoClientPath);
fakeDynamoClientModule.exports = {
  docClient: { send: (command) => sendMock(command) },
  MATCHES_TABLE: 'test-matches-table',
  PLAYERS_TABLE: 'test-players-table',
  COMMENTARY_RATE_LIMIT_TABLE: 'test-rate-limit-table',
};
Module._cache[dynamoClientPath] = fakeDynamoClientModule;
delete Module._cache[requireFromHere.resolve('./repository.js')];
const {
  recordMatchToDynamo,
  applyPlayerRatingUpdate,
  loadPlayers,
  getPlayerById,
  loadMatches,
  getMatchById,
} = requireFromHere('./repository.js');
const { initialPlayers, initialMatches } = requireFromHere('./seedData.js');

beforeEach(() => {
  sendMock = vi.fn(async () => ({}));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('repositoryの読み取りフォールバック (issue #589)', () => {
  it('loadPlayersはテーブルにデータがあればそのまま返しdegradedにしない', async () => {
    const items = [{ playerId: 'ai-x', name: 'X', rating: 1500 }];
    sendMock = vi.fn(async () => ({ Items: items }));
    await expect(loadPlayers()).resolves.toEqual({ players: items, degraded: false });
  });

  it('loadPlayersは空テーブルでは初期データのコピーを返しdegradedにしない', async () => {
    sendMock = vi.fn(async () => ({ Items: [] }));
    const { players, degraded } = await loadPlayers();
    expect(degraded).toBe(false);
    expect(players).toHaveLength(initialPlayers.length);
    // シードの共有シングルトンを汚染しないようコピーであること
    expect(players[0]).toEqual(initialPlayers[0]);
    expect(players[0]).not.toBe(initialPlayers[0]);
  });

  it('loadPlayersは取得失敗時に初期データへ縮退しdegradedにする', async () => {
    sendMock = vi.fn(async () => {
      throw new Error('DynamoDB unavailable');
    });
    const { players, degraded } = await loadPlayers();
    expect(degraded).toBe(true);
    expect(players.map((p) => p.playerId)).toEqual(initialPlayers.map((p) => p.playerId));
  });

  it('getPlayerByIdは未登録・取得失敗時に初期データへフォールバックし、無ければnull', async () => {
    sendMock = vi.fn(async () => ({}));
    const known = initialPlayers[0];
    await expect(getPlayerById(known.playerId)).resolves.toEqual(known);
    await expect(getPlayerById('no-such-player')).resolves.toBeNull();

    sendMock = vi.fn(async () => {
      throw new Error('DynamoDB unavailable');
    });
    await expect(getPlayerById(known.playerId)).resolves.toEqual(known);
  });

  it('loadMatchesはページを辿って集め、作成日時の降順で返す', async () => {
    sendMock = vi
      .fn()
      .mockResolvedValueOnce({
        Items: [{ matchId: 'old', createdAt: '2026-12-01T00:00:00.000Z' }],
        LastEvaluatedKey: { matchId: 'old' },
      })
      .mockResolvedValueOnce({
        Items: [{ matchId: 'new', createdAt: '2026-12-02T00:00:00.000Z' }],
      });
    const { matches, degraded } = await loadMatches();
    expect(degraded).toBe(false);
    expect(matches.map((m) => m.matchId)).toEqual(['new', 'old']);
    expect(sendMock).toHaveBeenCalledTimes(2);
    expect(sendMock.mock.calls[1][0].input.ExclusiveStartKey).toEqual({ matchId: 'old' });
  });

  it('loadMatchesは空・取得失敗時に初期データへフォールバックする（失敗時のみdegraded）', async () => {
    sendMock = vi.fn(async () => ({ Items: [] }));
    const empty = await loadMatches();
    expect(empty.degraded).toBe(false);
    expect(empty.matches.length).toBeGreaterThan(0);
    expect(empty.matches.length).toBeLessThanOrEqual(50);

    sendMock = vi.fn(async () => {
      throw new Error('DynamoDB unavailable');
    });
    const failed = await loadMatches();
    expect(failed.degraded).toBe(true);
    expect(failed.matches.map((m) => m.matchId)).toEqual(empty.matches.map((m) => m.matchId));
  });

  it('getMatchByIdは未登録時に初期データへフォールバックし、無ければnull', async () => {
    sendMock = vi.fn(async () => ({}));
    const known = initialMatches[0];
    await expect(getMatchById(known.matchId)).resolves.toEqual(known);
    await expect(getMatchById('no-such-match')).resolves.toBeNull();
  });
});

describe('DynamoDB失敗を握りつぶす箇所の[OpsError]ログ (issue #522)', () => {
  const player = initialPlayers[0];

  it.each([
    ['recordMatchToDynamo', () => recordMatchToDynamo({ matchId: 'm1' })],
    ['applyPlayerRatingUpdate', () => applyPlayerRatingUpdate(player, 16, true)],
    ['loadPlayers', () => loadPlayers()],
    ['getPlayerById', () => getPlayerById(player.playerId)],
    ['loadMatches', () => loadMatches()],
    ['getMatchById', () => getMatchById(initialMatches[0].matchId)],
  ])('%sは失敗を例外にせず、操作名とメッセージをログへ出す', async (operation, run) => {
    sendMock = vi.fn(async () => {
      throw new Error('DynamoDB unavailable');
    });
    // beforeEachのspyは呼び出し履歴が残るため、ここで消してから数える
    console.error.mockClear();

    await run();

    expect(console.error.mock.calls).toEqual([
      ['[OpsError]', JSON.stringify({ operation, message: 'DynamoDB unavailable' })],
    ]);
  });
});
