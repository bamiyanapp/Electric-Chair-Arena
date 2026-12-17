// issue #535: localStorageの試合履歴が上限なく増え続ける問題への対応。
// 保存時に最新MAX_STORED_MATCHES件へ切り詰める。既に上限を超えている
// 場合も、次回の保存時に切り詰められる。
export const MAX_STORED_MATCHES = 100;

export function prependMatch<T>(
  matches: T[],
  record: T,
  max: number = MAX_STORED_MATCHES
): T[] {
  return [record, ...matches].slice(0, max);
}
