// issue #535: localStorageの試合履歴が上限なく増え続ける問題への対応。
// 保存時に最新MAX_STORED_MATCHES件へ切り詰める。既に上限を超えている
// 場合も、次回の保存時に切り詰められる。
export const MAX_STORED_MATCHES = 100;

export function prependMatch<T>(
  matches: T[],
  record: T,
  max: number = MAX_STORED_MATCHES
): T[] {
  // 不正な上限（NaN・無限大・負数）では履歴を全消し・末尾切り落としに
  // ならないよう既定の上限へ寄せ、小数は切り捨てる。
  const limit =
    Number.isFinite(max) && max >= 0 ? Math.floor(max) : MAX_STORED_MATCHES;
  return [record, ...matches].slice(0, limit);
}
