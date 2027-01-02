import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

// dev-standardsの堅牢化チェックリストとの照合で見つかった未対応項目
// （issue #536）が、serverless.ymlに設定されていることを検証する。
// 生成テンプレートへの反映は `npx serverless package` でも確認する。
const yml = readFileSync(new URL('./serverless.yml', import.meta.url), 'utf-8');

describe('serverless.yml hardening (issue #536)', () => {
  it('protects both DynamoDB tables', () => {
    expect(yml.match(/DeletionPolicy: Retain/g)).toHaveLength(2);
    expect(yml.match(/UpdateReplacePolicy: Retain/g)).toHaveLength(2);
    expect(yml.match(/PointInTimeRecoveryEnabled: true/g)).toHaveLength(2);
    expect(yml.match(/DeletionProtectionEnabled: true/g)).toHaveLength(2);
  });

  it('sets a log retention period', () => {
    expect(yml).toContain('logRetentionInDays: 30');
  });

  it('does not expose start-match over HTTP (issue #524)', () => {
    expect(yml).not.toContain('path: start-match');
    expect(yml).toContain('handler: handler.startMatch');
  });

  it('sets the daily limits (issue #524)', () => {
    expect(yml).toContain("COMMENTARY_DAILY_LIMIT: '200'");
    expect(yml).toContain("SAVE_MATCH_DAILY_LIMIT_PER_IP: '50'");
    expect(yml).toContain("CLIENT_ERROR_DAILY_LIMIT_PER_IP: '20'");
  });

  it('does not allow all CORS origins', () => {
    expect(yml).not.toContain('cors: true');
    expect(yml).toContain("- 'https://bamiyanapp.github.io'");
    expect(yml).toContain("- 'http://localhost:3000'");
  });

  it('alarms on API Gateway 5xx errors via the existing topic', () => {
    expect(yml).toContain('ApiGateway5xxAlarm:');
    expect(yml).toContain('Namespace: AWS/ApiGateway');
    expect(yml).toContain('MetricName: 5XXError');
  });
});
