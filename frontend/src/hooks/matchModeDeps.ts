import type React from 'react';
import type { MatchSession } from './useMatchSession';
import type { ViewName } from './useSyncedView';

// 対戦モードごとのフックが、呼び出し側から受け取るもの。
export type MatchModeDeps = {
  session: MatchSession;
  matchTokenRef: React.MutableRefObject<number>;
  playSound: (src: string) => void;
  setCurrentView: (view: ViewName) => void;
};
