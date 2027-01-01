// ルール説明モーダル（issue #527でpage.tsxから抽出）。
import { GAME_RULES } from '@/constants/rules';
import { Modal } from './Modal';

// ルール説明モーダル・ゲーム内サマリーで使う説明文。数値はGAME_RULESから
// 都度埋め込むため、rules.tsの値と乖離しない。
const RULE_DESCRIPTIONS = [
  `${GAME_RULES.TOTAL_CHAIRS}脚の椅子が円形に並んでいます。交互に「電流を仕掛ける」側と「座る椅子を選ぶ」側を担当します。`,
  `安全な椅子を選んだ場合、その椅子番号の点数を獲得します。先に${GAME_RULES.WINNING_SCORE}点を取ったプレイヤーの勝利です。`,
  `電流が仕掛けられた椅子を選んでしまうと感電し、スコアが0にリセットされます。${GAME_RULES.MAX_SHOCKS}回感電すると敗北です。`,
  `残り椅子が${GAME_RULES.MIN_CHAIRS_TO_END}脚になった時点で試合終了。得点が高い方が勝ち、同点なら感電回数が少ない方が勝ち、それも同じなら引き分けです。`,
];

export function RulesModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal labelledBy="rules-title" onClose={onClose}>
      <div className="bg-white rounded-xl shadow-lg p-6 max-w-md w-full space-y-4">
        <div className="flex justify-between items-center">
          <h3 id="rules-title" className="text-lg font-bold text-gray-900">ルール説明</h3>
          <button onClick={onClose} aria-label="閉じる" className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>
        <ul className="space-y-3 text-sm text-gray-700 text-left list-disc list-inside">
          {RULE_DESCRIPTIONS.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ul>
        <button onClick={onClose} className="w-full px-4 py-2 bg-blue-600 text-white font-bold rounded-md hover:bg-blue-700">閉じる</button>
      </div>
    </Modal>
  );
}
