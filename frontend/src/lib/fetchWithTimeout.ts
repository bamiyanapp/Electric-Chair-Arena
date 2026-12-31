// issue #526: API呼び出しにタイムアウトを付ける。
// AbortSignal.timeoutは古いiOS Safariに無いため、AbortControllerと
// setTimeoutで実装する。タイムアウト時はfetchが例外になり、
// 呼び出し側の既存の失敗経路（フォールバック）へ合流する。
export const API_TIMEOUT_MS = 8000;
export const SAVE_MATCH_TIMEOUT_MS = 10000;

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = API_TIMEOUT_MS
): Promise<Response> {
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
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', abortFromCaller);
  }
}
