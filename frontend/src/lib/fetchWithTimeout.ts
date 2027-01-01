// issue #526: API呼び出しにタイムアウトを付ける。
// AbortSignal.timeoutは古いiOS Safariに無いため、AbortControllerと
// setTimeoutで実装する。タイムアウト時はfetchが例外になり、
// 呼び出し側の既存の失敗経路（フォールバック）へ合流する。
// fetchは応答ヘッダーの受信で解決するため、本文の読み取りはreadで渡して
// 制限時間の中で行う（本文の受信が止まった場合も中断するため）。
export const API_TIMEOUT_MS = 8000;
export const SAVE_MATCH_TIMEOUT_MS = 10000;

export async function fetchWithTimeout<T = Response>(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = API_TIMEOUT_MS,
  read: (res: Response) => T | Promise<T> = (res) => res as T
): Promise<T> {
  const controller = new AbortController();
  // 呼び出し側のsignal（画面遷移等による中断）を上書きで捨てない。
  // どちらか一方の中断でfetchを止める（issue #589の品質強化）。
  const callerSignal = init.signal;
  const abortFromCaller = () => controller.abort(callerSignal?.reason);
  if (callerSignal?.aborted) {
    abortFromCaller();
  } else {
    callerSignal?.addEventListener('abort', abortFromCaller, { once: true });
  }
  // 不正なタイムアウト値（NaN・無限大・0以下）は即時中断や無期限待ちに
  // なるため、既定値へ寄せる
  const effectiveTimeoutMs =
    Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : API_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), effectiveTimeoutMs);
  try {
    return await read(await fetch(url, { ...init, signal: controller.signal }));
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', abortFromCaller);
  }
}
