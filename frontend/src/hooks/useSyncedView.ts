'use client';

// issue #527 フェーズ4: page.tsxから抽出した、画面遷移とURLの同期フック。

import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';

export type ViewName = 'LOBBY' | 'RESULT' | 'GAME' | 'PVP_GAME' | 'LEADERBOARD' | 'SCOREBOARDS';

// currentView(React state)とURLの`view`クエリパラメータを双方向に同期させる。
// router.pushによるURL反映は非同期(次のレンダーで反映)なため、setCurrentView
// 直後はURL側がまだ古い値のままになる。この間にURL同期effectが古い値で
// currentViewを巻き戻してしまうのを、pendingViewRefで一時的にガードする。
// matchTokenRefは進行中の試合から離脱(ロビーへ戻る)したことを非同期のターン
// 処理に伝えるためのトークンで、対戦画面側のガード判定にも使うため公開する。
export function useSyncedView(): {
  currentView: ViewName;
  setCurrentView: (view: ViewName) => void;
  matchTokenRef: React.MutableRefObject<number>;
} {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const viewFromUrl = searchParams.get('view') as ViewName | null;
  const [currentView, setCurrentViewState] = useState<ViewName>(viewFromUrl || 'LOBBY');
  // pendingViewRefはviewFromUrl（URL側）が実際にこの値に追いつくまで
  // 保持し続ける。currentViewはsetCurrentView呼び出し時点で即座に更新
  // されるため、currentViewとの一致で判定すると常に即座にクリアされて
  // しまい、URL反映の遅延中はガードとして機能しない。
  const pendingViewRef = React.useRef<ViewName | null>(null);
  // setCurrentView呼び出しごとに発行するトークン。同じviewへ短時間に
  // 複数回ナビゲートした場合、古い呼び出しのタイムアウトが新しい呼び出しの
  // pendingViewRefを誤って解除してしまわないようにするための識別子。
  const pendingTokenRef = React.useRef(0);
  // ロビーへ戻るたびに増やすトークン。進行中のターン処理(sleep等で一時停止中の
  // 非同期処理)がこのトークンを起動時点の値と比較し、不一致ならstate更新を
  // 中断する。これにより、離脱後に開始した別の試合の状態を古いターン処理が
  // 上書きしてしまうのを防ぐ。
  const matchTokenRef = React.useRef(0);
  // pendingViewRefをタイムアウトで解除した際、URL同期effectを再実行させる
  // ためのトリガー。ref変更はReactの再レンダリングを引き起こさないため、
  // この状態変化がない場合タイムアウトでの解除がeffectに反映されない。
  const [pendingGuardTick, setPendingGuardTick] = useState(0);

  useEffect(() => {
    // viewパラメータが無いURLはLOBBYを表す（setCurrentViewのLOBBY分岐を参照）。
    const effectiveUrlView = viewFromUrl || 'LOBBY';
    if (pendingViewRef.current !== null) {
      if (effectiveUrlView === pendingViewRef.current) {
        pendingViewRef.current = null;
      } else {
        return;
      }
    }
    if (effectiveUrlView !== currentView) {
      setCurrentViewState(effectiveUrlView);
    }
  }, [viewFromUrl, currentView, pendingGuardTick]);

  const setCurrentView = (view: ViewName) => {
    if (view === 'LOBBY') {
      // 進行中の試合から離脱するため、以降このトークンを起動時点の値と
      // 比較する進行中の非同期ターン処理はすべて無効化される。
      matchTokenRef.current += 1;
    }
    // viewがcurrentViewと同値の場合、setCurrentViewStateはReactにより
    // 再レンダリングがバイパスされるためeffectが再実行されず、
    // pendingViewRefをセットすると永久に解除されなくなる。
    if (view !== currentView) {
      pendingViewRef.current = view;
      // ブラウザの戻る/進む操作等でURLがこのview以外の値に変化した場合、
      // pendingViewRefはviewFromUrlと一致するまで永久に残り続けてしまい、
      // それ以降のURL同期effectがすべて機能しなくなる。router.pushによる
      // URL反映は通常一瞬で完了するため、十分待ってもまだ自分が設定した
      // 値のままであればガードを解除し、URL同期effectを再実行させる。
      // tokenで「この呼び出し自身が設定したpendingViewRefか」を判定する
      // ことで、短時間に同じviewへ再度ナビゲートした場合に古いタイムアウトが
      // 新しい呼び出しのガードを誤って解除してしまうのを防ぐ。
      const token = (pendingTokenRef.current += 1);
      setTimeout(() => {
        if (pendingTokenRef.current === token && pendingViewRef.current === view) {
          pendingViewRef.current = null;
          setPendingGuardTick((t) => t + 1);
        }
      }, 2000);
    }
    setCurrentViewState(view);
    const params = new URLSearchParams(searchParams.toString());
    if (view === 'LOBBY') {
      params.delete('view');
    } else {
      params.set('view', view);
    }
    const queryString = params.toString();
    const newUrl = queryString ? `${pathname}?${queryString}` : pathname;
    router.push(newUrl, { scroll: false });
  };

  return { currentView, setCurrentView, matchTokenRef };
}

