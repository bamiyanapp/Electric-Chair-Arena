import type { Player } from '@/game/types';

// プレイヤー一覧のモック（バックエンド未到達時のフォールバック用）
export const getMockPlayers = (): Player[] => [
  { playerId: 'ai-okano', name: '岡野陽一風AI', type: 'personality', rating: 1550, winCount: 42, matchCount: 80 },
  { playerId: 'ai-koyabu', name: '小籔千豊風AI', type: 'personality', rating: 1600, winCount: 55, matchCount: 90 },
  { playerId: 'ai-junior', name: '千原ジュニア風AI', type: 'personality', rating: 1620, winCount: 61, matchCount: 100 },
  { playerId: 'ai-random', name: 'ランダムAI', type: 'random', rating: 1400, winCount: 20, matchCount: 70 },
  { playerId: 'ai-rule-based', name: '期待値計算AI', type: 'rule_based', rating: 1520, winCount: 35, matchCount: 75 },
  { playerId: 'ai-nash', name: 'ナッシュ均衡AI', type: 'nash', rating: 1650, winCount: 70, matchCount: 95 },
];
