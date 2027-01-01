import React from 'react';
import { GAME_RULES } from '@/constants/rules';
import type { GameLog } from '@/game/types';
import { getChairClassAndContent, type ChairVisualStatus } from './chairAppearance';

// 人間対AIモード・PVPモード共通の円形椅子盤面。ゲーム進行ロジック(誰の番か、
// 勝敗判定など)は呼び出し側が保持し、このコンポーネントは見た目の状態計算と
// 配置のみを担当する。GAME_RULES.TOTAL_CHAIRSはテストでモックされるため、
// 各テストの椅子数設定に追従する。
export function ChairBoard({
  remainingChairs,
  logs,
  shockedChair,
  highlightedChair,
  getExtraStatus,
  isDisabled,
  onChairClick,
  overlay,
}: {
  remainingChairs: number[];
  logs: GameLog[];
  shockedChair: number | null;
  highlightedChair: number | null;
  getExtraStatus?: (chair: number) => ChairVisualStatus | null;
  isDisabled: (chair: number, isAvailable: boolean) => boolean;
  onChairClick: (chair: number) => void;
  overlay?: React.ReactNode;
}) {
  return (
    <div className="relative w-80 h-80 mx-auto bg-gray-50 rounded-full border border-gray-200 shadow-inner flex items-center justify-center my-6 overflow-hidden">
      <div className="w-4 h-4 bg-gray-300 rounded-full z-10 shadow-sm"></div>

      {Array.from({ length: GAME_RULES.TOTAL_CHAIRS }, (_, i) => i + 1).map(chair => {
        const isAvailable = remainingChairs.includes(chair);
        const radius = 38;
        const angle = (chair * 30 - 90) * (Math.PI / 180);
        const left = 50 + radius * Math.cos(angle);
        const top = 50 + radius * Math.sin(angle);

        const chairStatus: ChairVisualStatus = (() => {
          if (shockedChair === chair) return 'SHOCKING';
          const extra = getExtraStatus?.(chair);
          if (extra) return extra;
          if (highlightedChair === chair) return 'HIGHLIGHTED';
          if (!isAvailable) {
            const log = logs.find(l => l.chosenChair === chair);
            if (log) {
              return log.isShocked ? 'PAST_SHOCKED' : 'PAST_SAFE';
            }
            return 'UNAVAILABLE';
          }
          return 'AVAILABLE';
        })();

        const { chairClass, chairContent } = getChairClassAndContent(chairStatus, chair);

        return (
          <button
            key={chair}
            disabled={isDisabled(chair, isAvailable)}
            aria-label={`椅子${chair}番${isAvailable ? '' : '（選択済み）'}`}
            style={{
              position: 'absolute',
              left: `${left}%`,
              top: `${top}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className={`w-14 h-14 rounded-full font-bold flex items-center justify-center transition-all duration-300 ${chairClass}`}
            onClick={() => onChairClick(chair)}
          >
            {chairContent}
          </button>
        );
      })}

      {overlay}
    </div>
  );
}
