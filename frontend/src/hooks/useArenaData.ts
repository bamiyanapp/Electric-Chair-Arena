'use client';

// issue #527: page.tsxから抽出した、一覧データ（プレイヤー・ランキング・過去の試合）の取得フック。

import { useState, useEffect } from 'react';
import { getMockPlayers } from '@/constants/mockPlayers';
import { LEGACY_MOCK_MATCH_ID } from '@/game/storage';
import type { MatchRecord, Player } from '@/game/types';
import { fetchLeaderboardData, fetchMatchesData, fetchPlayersData } from '@/lib/api';
import { readStoredMatches } from '@/lib/matchHistory';

const sortByRating = (players: Player[]) => [...players].sort((a, b) => b.rating - a.rating);

export function useArenaData() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [leaderboard, setLeaderboard] = useState<Player[]>([]);
  const [matchesList, setMatchesList] = useState<MatchRecord[]>([]);
  // 一覧系APIの失敗・縮退応答時に立て、成功時に下ろす（issue #521）。
  // 取得元ごとに持つ。別の一覧の成功で下ろすと、参考データが画面に残ったまま
  // 案内が消えるため。
  const [fallbackSources, setFallbackSources] = useState({ players: false, leaderboard: false, matches: false });
  const isBackendUnavailable = Object.values(fallbackSources).some(Boolean);
  // 人間対AIモードで選択中の対戦相手。一覧の取得後に初期値を入れる。
  const [player2Id, setPlayer2Id] = useState<string>('');

  const setSourceFallback = (source: keyof typeof fallbackSources, isFallback: boolean) => {
    setFallbackSources(prev => ({ ...prev, [source]: isFallback }));
  };

  const fetchMatches = async () => {
    try {
      const data = await fetchMatchesData();
      if (data) {
        setMatchesList(data.matches.filter((m: MatchRecord) => m.matchId !== LEGACY_MOCK_MATCH_ID));
        setSourceFallback('matches', data.degraded);
        return;
      }
    } catch (e) {
      console.warn('API call failed, fallback to local storage', e);
    }
    setSourceFallback('matches', true);

    // APIが呼べない場合はLocalStorageから取得する。保存分も無ければ空状態を
    // 表示する。架空の試合を生成して実データのように見せることはしない
    // （issue #521）。
    try {
      setMatchesList(readStoredMatches());
    } catch (e) {
      console.warn('Failed to parse local matches', e);
      setMatchesList([]);
    }
  };

  const applyFetchedPlayers = (fetchedPlayers: Player[]) => {
    setPlayers(fetchedPlayers);
    if (fetchedPlayers.length >= 2) {
      setPlayer2Id(prev => prev || fetchedPlayers[1].playerId);
    }
    return fetchedPlayers;
  };

  const fetchPlayers = async () => {
    try {
      const data = await fetchPlayersData();
      if (data && data.players.length > 0) {
        setSourceFallback('players', data.degraded);
        return applyFetchedPlayers(data.players);
      }
    } catch (e) {
      console.warn('Failed to fetch players, falling back to mock data', e);
    }

    setSourceFallback('players', true);
    return applyFetchedPlayers(getMockPlayers());
  };

  const fetchLeaderboard = async () => {
    try {
      const data = await fetchLeaderboardData();
      if (data && data.leaderboard.length > 0) {
        setLeaderboard(data.leaderboard);
        setSourceFallback('leaderboard', data.degraded);
        return;
      }
    } catch (e) {
      console.warn('Failed to fetch leaderboard, falling back to mock data', e);
    }

    setSourceFallback('leaderboard', true);
    setLeaderboard(sortByRating(players));
  };

  // 初回データロード
  useEffect(() => {
    fetchPlayers().then(loadedPlayers => {
      setLeaderboard(sortByRating(loadedPlayers));
    });
  }, []);

  return {
    players,
    leaderboard,
    matchesList,
    isBackendUnavailable,
    player2Id,
    setPlayer2Id,
    fetchMatches,
    fetchLeaderboard,
  };
}
