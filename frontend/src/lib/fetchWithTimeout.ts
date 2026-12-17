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
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
