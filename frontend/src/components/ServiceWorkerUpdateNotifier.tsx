'use client';

import { useEffect, useState } from 'react';

// Service Workerの更新通知（issue #589）。PWAとしてホーム画面に追加した
// 状態では、新しいバージョンへ切り替わったことに気づきにくい。ページ
// 読み込み時点で既にService Workerの制御下にあった場合のみ（初回
// インストールではなく既存バージョンからの切り替わりの場合のみ）、
// controllerchangeを「更新」とみなして再読み込みを促すバナーを出す。
// 対戦中の操作を妨げないよう、自動的な強制リロードはしない。
// dev-standards/shared/pwa/UpdateNotifier.jsxはBootstrap向けクラス名のため、
// Tailwind構成の本リポジトリでは個別実装とする。
export default function ServiceWorkerUpdateNotifier() {
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const hadControllerAtLoad = Boolean(navigator.serviceWorker.controller);
    const handleControllerChange = () => {
      if (hadControllerAtLoad) {
        setUpdateAvailable(true);
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  if (!updateAvailable) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-gray-900 px-4 py-2 text-sm text-white shadow-lg"
    >
      <span>新しいバージョンがあります。</span>
      <button
        onClick={() => window.location.reload()}
        className="font-bold text-blue-300 hover:underline"
      >
        再読み込み
      </button>
      <button
        onClick={() => setUpdateAvailable(false)}
        aria-label="更新通知を閉じる"
        className="text-gray-300 hover:text-white"
      >
        ×
      </button>
    </div>
  );
}
