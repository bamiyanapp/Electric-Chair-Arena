export function PvpStartPanel({
  loading,
  onBack,
  onStartPvp,
}: {
  loading: boolean;
  onBack: () => void;
  onStartPvp: () => void;
}) {
  return (
    <>
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-semibold">人対人 (ローカル対戦) モード</h2>
        <button onClick={onBack} className="text-gray-500 hover:underline">ロビーへ戻る</button>
      </div>

      <div className="text-center mt-8">
        <button
          onClick={onStartPvp}
          disabled={loading}
          className="px-8 py-3 bg-orange-600 text-white font-bold rounded-md hover:bg-orange-700 disabled:opacity-50 transition-colors shadow-sm"
        >
          {loading ? '対戦準備中...' : '対戦開始'}
        </button>
      </div>
    </>
  );
}
