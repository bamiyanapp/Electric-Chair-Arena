import { Modal } from './Modal';

export function LeaveConfirmModal({ onLeave, onCancel }: { onLeave: () => void; onCancel: () => void }) {
  return (
    <Modal labelledBy="leave-confirm-title" onClose={onCancel}>
      <div className="bg-white rounded-xl shadow-lg p-6 max-w-sm w-full text-center space-y-4">
        <h3 id="leave-confirm-title" className="text-lg font-bold text-gray-900">ロビーへ戻りますか？</h3>
        <p className="text-sm text-gray-600">進行中の試合は失われます。</p>
        <div className="flex gap-3 justify-center">
          <button onClick={onLeave} className="px-4 py-2 bg-red-600 text-white font-bold rounded-md hover:bg-red-700">ロビーへ戻る</button>
          <button onClick={onCancel} className="px-4 py-2 bg-gray-200 text-gray-700 font-bold rounded-md hover:bg-gray-300">キャンセル</button>
        </div>
      </div>
    </Modal>
  );
}
