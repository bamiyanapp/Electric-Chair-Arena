import { describe, it, expect } from 'vitest';
import { buildContentSecurityPolicy } from './contentSecurityPolicy';

describe('buildContentSecurityPolicy (#589)', () => {
  it('API URL未設定時はconnect-srcがselfのみ', () => {
    const policy = buildContentSecurityPolicy(undefined);
    expect(policy).toContain("connect-src 'self';");
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("base-uri 'self'");
    expect(policy).toContain("form-action 'self'");
  });

  it('API URL設定時はそのオリジンだけをconnect-srcへ追加する', () => {
    const policy = buildContentSecurityPolicy('https://abc123.execute-api.ap-northeast-1.amazonaws.com/dev');
    expect(policy).toContain(
      "connect-src 'self' https://abc123.execute-api.ap-northeast-1.amazonaws.com;",
    );
  });

  it('不正なAPI URLでは接続先を追加しない', () => {
    const policy = buildContentSecurityPolicy('not-a-url');
    expect(policy).toContain("connect-src 'self';");
  });

  it('meta方式で無効なframe-ancestors・report-uriを含めない', () => {
    const policy = buildContentSecurityPolicy('https://example.com');
    expect(policy).not.toContain('frame-ancestors');
    expect(policy).not.toContain('report-uri');
  });
});
