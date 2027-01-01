import { Modal } from './Modal';

export function ResumeMatchModal({ onResume, onDiscard }: { onResume: () => void; onDiscard: () => void }) {
  return (
    <Modal labelledBy="resume-match-title" onClose={onDiscard}>
      <div className="bg-white rounded-xl shadow-lg p-6 max-w-sm w-full text-center space-y-4">
        <h3 id="resume-match-title" className="text-lg font-bold text-gray-900">前回の試合を再開しますか？</h3>
        <p className="text-sm text-gray-600">リロード等により中断された対戦が見つかりました。</p>
        <div className="flex gap-3 justify-center">
          <button onClick={onResume} className="px-4 py-2 bg-green-600 text-white font-bold rounded-md hover:bg-green-700">再開する</button>
          <button onClick={onDiscard} className="px-4 py-2 bg-gray-200 text-gray-700 font-bold rounded-md hover:bg-gray-300">破棄する</button>
        </div>
      </div>
    </Modal>
  );
}
