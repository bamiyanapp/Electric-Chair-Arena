// AIプレイヤーの意思決定戦略（issue #528: handler.jsから抽出）。
// 乱数の呼び出し順序を含め、抽出前と挙動を変えていない。
const { GAME_RULES, getNumToSet } = require('./rules.js');
const { getNashMove } = require('./nash.js');


// 岡野AIが座る側で、高得点椅子を狙うセオリーを無視して完全ランダムに
// 全ツッパする「一発狙いの博打」を選ぶ確率。
const OKANO_CHOOSE_WILDCARD_PROB = 0.15;

// 重み関数に従って要素から確率的に1つを選ぶ。weightFnは各要素に対して
// 0以上の重みを返す必要がある。合計が0以下の場合は一様ランダムに
// フォールバックする。
function weightedRandomChoice(items, weightFn) {
  const weights = items.map(weightFn);
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) {
    return items[Math.floor(Math.random() * items.length)];
  }
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

// 重み関数に従って、重複無しでcount個を確率的に選ぶ。
function weightedSampleWithoutReplacement(items, weightFn, count) {
  const pool = [...items];
  const result = [];
  while (result.length < count && pool.length > 0) {
    const pick = weightedRandomChoice(pool, weightFn);
    result.push(pick);
    pool.splice(pool.indexOf(pick), 1);
  }
  return result;
}

// 各キャラクターAIの設置(set)戦略。shuffledは呼び出し元(computeAiMove)で
// 1回だけ計算されたシャッフル済み残り椅子で、Math.random()の呼び出し順序を
// 変えないよう各戦略関数へそのまま渡す(既存テストが実際の乱数呼び出し列に
// 依存しているため、この計算タイミングは崩せない)。
function computeOkanoSetMove(remainingChairs, numToSet, shuffled) {
  // 岡野：あえて大きな数字（10,11,12）に仕掛けるか、裏をかいて1に仕掛けるギャンブル戦略
  const highChairs = remainingChairs.filter(c => c >= 9);
  if (highChairs.length > 0 && Math.random() > 0.4) {
    return {
      setChairs: [...highChairs].sort(() => 0.5 - Math.random()).slice(0, numToSet),
      reasoning: `「ここは勝負どころ。あいつは絶対高得点（10〜12）を欲しがって座りにくるはず。そこに罠を張るのが勝負師ってものよ！」`,
    };
  }
  return { setChairs: shuffled.slice(0, numToSet), reasoning: `「ギャンブラーの直感。ランダムに見えて一番えぐい位置に仕掛けてやったわ。」` };
}

function computeKoyabuSetMove(remainingChairs, numToSet, shuffled) {
  // 小籔：理詰め。中間点数の椅子を好む
  const midChairs = remainingChairs.filter(c => c >= 4 && c <= 8);
  if (midChairs.length > 0) {
    return {
      setChairs: [...midChairs].sort(() => 0.5 - Math.random()).slice(0, numToSet),
      reasoning: `「まあ普通に考えて、大勝負に出る勇気もない、かといって1点とかで刻むのも嫌な奴は、中間の4〜8辺りに逃げるんですわ。そこを突くのがセオリー。」`,
    };
  }
  return { setChairs: shuffled.slice(0, numToSet), reasoning: `「残った選択肢から考えて、ここが最も論理的な罠の位置ですわ。」` };
}

function computeJuniorSetMove(remainingChairs, numToSet) {
  // ジュニア：座る側と同じく、両極端を避けた中央値寄りの重みで
  // 仕掛ける位置を選ぶ(以前はai-randomと全く同じ実装だった)
  const sortedAsc = [...remainingChairs].sort((a, b) => a - b);
  const median = sortedAsc[Math.floor(sortedAsc.length / 2)];
  const setChairs = weightedSampleWithoutReplacement(remainingChairs, c => 1 / (1 + (c - median) ** 2), numToSet);
  return { setChairs, reasoning: `「ええか、両極端に逃げる奴はすぐ底が知れる。読み合いの本質はド真ん中付近に潜んどるんや。」` };
}

function computeRuleBasedSetMove(remainingChairs, numToSet, opponentScore, opponentShocks) {
  // 期待値計算：相手があと1回の感電で敗北する場合は、得点効率を無視して
  // 選ばれやすさが均等な椅子から仕留めにいく(相手の設置傾向と同様、
  // 相手がどの椅子を選ぶかも不明なため、一様に確率的な狙い撃ちとなる)。
  // それ以外の場面では、罠の位置は相手の設置傾向が不明なため、確実に
  // 狙われる最高得点椅子に固定するのではなく、相手の勝利に必要な
  // 残り得点を超える価値は無いとみなした実効価値に比例した確率で仕掛ける。
  const isKillMode = opponentShocks >= GAME_RULES.MAX_SHOCKS - 1;
  if (isKillMode) {
    return {
      setChairs: weightedSampleWithoutReplacement(remainingChairs, () => 1, numToSet),
      reasoning: `「(計算機AI) 相手はあと1回の感電で敗北します。得点効率よりも仕留めることを優先し、確率的に狙い撃ちます。」`,
    };
  }
  const effectiveMax = Math.max(0, GAME_RULES.WINNING_SCORE - opponentScore);
  return {
    setChairs: weightedSampleWithoutReplacement(remainingChairs, c => Math.min(c, effectiveMax), numToSet),
    reasoning: `「(計算機AI) 相手の勝利に必要な残り得点(${effectiveMax}点)を踏まえた実効価値に比例した確率分布に基づき電流を仕掛けます。」`,
  };
}

// 各キャラクターAIの選択(choose)戦略。
function computeOkanoChooseMove(remainingChairs) {
  // 岡野：基本は高得点椅子ほど選ばれやすい重みで狙うが、性格に見合った
  // 博打として一定確率でセオリーを無視した全ランダム選択を混ぜる
  // (以前は高得点椅子があれば必ずその最大値を選ぶ完全決定的な実装で、
  // 数ターンで座る位置を読み切られてしまっていた)
  if (Math.random() < OKANO_CHOOSE_WILDCARD_PROB) {
    const chosenChair = remainingChairs[Math.floor(Math.random() * remainingChairs.length)];
    return { chosenChair, reasoning: `「たまにはセオリー無視や！ここは直感一本、椅子${chosenChair}に全部賭ける！」` };
  }
  const chosenChair = weightedRandomChoice(remainingChairs, c => c * c);
  return { chosenChair, reasoning: `「ここで小さい数字座ってチマチマ点稼いでも男がすたりますわ！椅子${chosenChair}で一気に40点に近づいたる！」` };
}

function computeKoyabuChooseMove(remainingChairs) {
  // 小籔：低得点椅子ほど選ばれやすい重みで、安全志向を保ちつつ
  // 完全には決定的にしない
  const maxChair = Math.max(...remainingChairs);
  const chosenChair = weightedRandomChoice(remainingChairs, c => (maxChair - c + 1) ** 2);
  return { chosenChair, reasoning: `「高得点は魅力やけど、そこに電流仕掛けられて感電してライフ削られるのは一番あきません。低得点で安全そうな椅子${chosenChair}から丁寧にいきまっせ。」` };
}

function computeJuniorChooseMove(remainingChairs) {
  // ジュニア：両極端を避け、中央値付近ほど選ばれやすい重みで選ぶ
  const sortedAsc = [...remainingChairs].sort((a, b) => a - b);
  const median = sortedAsc[Math.floor(sortedAsc.length / 2)];
  const chosenChair = weightedRandomChoice(remainingChairs, c => 1 / (1 + (c - median) ** 2));
  return { chosenChair, reasoning: `「相手は俺が高得点を狙うと思ってるやろうし、安全に低いとこ座るのも見透かされてる。ここはあえてド真ん中付近、椅子${chosenChair}が一番心理的に狙われにくい位置や。」` };
}

function computeRuleBasedChooseMove(remainingChairs, selfScore) {
  // 期待値計算：罠の位置は相手の設置傾向が不明なため残り椅子に
  // 一様分布すると仮定すると、生存確率はどの椅子を選んでも同じに
  // なり、期待値は得点に比例する。よって常に最高得点椅子を選ぶ
  // のではなく、自分の勝利に必要な残り得点を超える価値は無いと
  // みなした実効価値に比例した確率で選ぶ(必要以上に高得点の椅子を
  // 無理に狙いにいかない)
  const effectiveMax = Math.max(0, GAME_RULES.WINNING_SCORE - selfScore);
  const chosenChair = weightedRandomChoice(remainingChairs, c => Math.min(c, effectiveMax));
  return { chosenChair, reasoning: `「(計算機AI) 勝利に必要な残り得点(${effectiveMax}点)を踏まえた実効価値に比例した確率でシート${chosenChair}を選択。」` };
}

// 親（設置）：残りの椅子の1/3程度に電流をセットする。
function computeSetMove(playerId, remainingChairs, opponentScore, opponentShocks) {
  const numToSet = getNumToSet(remainingChairs.length);
  const shuffled = [...remainingChairs].sort(() => 0.5 - Math.random());

  let move;
  if (playerId === 'ai-okano') {
    move = computeOkanoSetMove(remainingChairs, numToSet, shuffled);
  } else if (playerId === 'ai-koyabu') {
    move = computeKoyabuSetMove(remainingChairs, numToSet, shuffled);
  } else if (playerId === 'ai-junior') {
    move = computeJuniorSetMove(remainingChairs, numToSet);
  } else if (playerId === 'ai-rule-based') {
    move = computeRuleBasedSetMove(remainingChairs, numToSet, opponentScore, opponentShocks);
  } else {
    // ランダム
    move = { setChairs: shuffled.slice(0, numToSet), reasoning: `「ランダムに電流を配置。完全な確率論でのアプローチです。」` };
  }

  // 整合性を保つため、万が一空っぽなら補完
  if (move.setChairs.length === 0) {
    move.setChairs = shuffled.slice(0, numToSet);
  }
  return move;
}

// 子（選択）：椅子に座る。
function computeChooseMove(playerId, remainingChairs, selfScore) {
  if (playerId === 'ai-okano') {
    return computeOkanoChooseMove(remainingChairs);
  } else if (playerId === 'ai-koyabu') {
    return computeKoyabuChooseMove(remainingChairs);
  } else if (playerId === 'ai-junior') {
    return computeJuniorChooseMove(remainingChairs);
  } else if (playerId === 'ai-rule-based') {
    return computeRuleBasedChooseMove(remainingChairs, selfScore);
  }
  const chosenChair = remainingChairs[Math.floor(Math.random() * remainingChairs.length)];
  return { chosenChair, reasoning: `「ランダムに椅子 ${chosenChair} を選択します。」` };
}

// AIの行動と思考。matchState(スコア・感電回数)は任意で、省略時(undefined)は
// 各AIとも従来通り状態非依存のロジックにフォールバックする。matchState.opponentHistory
// (相手の設置/選択履歴。issue #167)は現状ai-nash(getNashMove)のみが利用し、
// 他のキャラクターAIは無視する。
function computeAiMove(playerId, role, remainingChairs, matchState = {}) {
  const { selfScore = 0, opponentScore = 0, opponentShocks = 0 } = matchState;

  // ナッシュ均衡AIは共通ロジックを使用
  if (playerId === 'ai-nash') {
    return getNashMove(playerId, role, remainingChairs, matchState);
  }

  if (role === 'set') {
    return computeSetMove(playerId, remainingChairs, opponentScore, opponentShocks);
  }
  return computeChooseMove(playerId, remainingChairs, selfScore);
}

// 自己対戦ベンチマーク(benchmark.js)から対局状態を考慮した手を直接
// 計算するために公開する(issue #166)。

module.exports = { computeAiMove, computeSetMove, computeChooseMove, weightedRandomChoice };
