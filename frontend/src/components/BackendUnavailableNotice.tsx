// 一覧系API（プレイヤー・ランキング・過去試合）が失敗、または縮退応答
// （degraded: true）の場合に表示する案内（issue #521）。モックの戦績や
// ローカル保存分を実データのように見せないための表示である。
const BACKEND_UNAVAILABLE_MESSAGE = 'サーバーに接続できないため、参考データを表示しています。';

// バックエンド未接続の案内（issue #521）。ロビー・ランキング・過去の
// スコアボード一覧で共通に使う。
export function BackendUnavailableNotice() {
  return (
    <p role="status" className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800">
      {BACKEND_UNAVAILABLE_MESSAGE}
    </p>
  );
}
