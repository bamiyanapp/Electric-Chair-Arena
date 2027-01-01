// 対戦相手選択・プレイヤー一覧でAIの性格・戦略を一言で伝えるための説明文。
export const AI_DESCRIPTIONS: Record<string, string> = {
  'ai-okano': 'ギャンブラータイプ。高得点を狙って大胆に椅子を仕掛けてくる。',
  'ai-koyabu': '安全志向タイプ。リスクの低い椅子を堅実に選ぶ。',
  'ai-junior': '心理戦タイプ。相手の裏を読んで逆を突いてくる。',
  'ai-random': '完全ランダムに椅子を選ぶ、無戦略のAI。',
  'ai-rule-based': '期待値計算に基づき合理的にプレイするAI。',
  'ai-nash': 'ナッシュ均衡に基づく理論上の最適プレイを行うAI。',
};
