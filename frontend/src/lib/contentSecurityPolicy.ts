// Content-Security-Policy の組み立て（issue #589）。
//
// 配信は GitHub Pages（静的ホスティング）でレスポンスヘッダーを付与
// できないため、layout.tsx の <meta httpEquiv="Content-Security-Policy">
// で付与する。meta 方式では frame-ancestors / report-uri は無効なため
// 含めない（クリックジャッキング対策はヘッダー付与可能な配信への移行時）。
//
// script-src / style-src の 'unsafe-inline' は、Next.js の静的エクスポートが
// インラインスクリプト（RSCペイロード・SW登録）とインラインスタイルを
// 出力するため現時点では必須。これでも object-src 'none'・base-uri 'self'・
// form-action 'self'・connect-src の限定により、外部への送信先と
// プラグイン・base 書き換えは塞げる。
export function buildContentSecurityPolicy(apiUrl: string | undefined): string {
  const connectSrc = ["'self'"];
  if (apiUrl) {
    try {
      // API のオリジンだけを許可する（パスまで含めると末尾スラッシュの
      // 有無で一致判定が変わるため、オリジン単位に丸める）。
      connectSrc.push(new URL(apiUrl).origin);
    } catch {
      // 不正な NEXT_PUBLIC_API_URL では API 接続先を許可しない。
      // アプリ本体は getApiUrl() 側で警告を出すため、ここでは黙って落とす。
    }
  }
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self'",
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(' ')}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}
