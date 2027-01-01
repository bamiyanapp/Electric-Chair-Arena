import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

// '[OpsError]'ログを検知する定義（issue #522）が、serverless.ymlに揃っていることを
// 検証する。関数を追加してMetricFilterを忘れると、その関数の握りつぶしは通知されない。
// 生成テンプレートへの反映は `npx serverless package` でも確認する。
const yml = readFileSync(new URL('./serverless.yml', import.meta.url), 'utf-8');

const functionsSection = yml.slice(yml.indexOf('\nfunctions:'), yml.indexOf('\nplugins:'));
// opsAlertは通知を送る側のため対象外（自分のログで自分を起動させない）
const apiFunctions = [...functionsSection.matchAll(/^ {2}(\w+):$/gm)]
  .map(([, name]) => name)
  .filter((name) => name !== 'opsAlert');

// resources.Resources直下（4スペース）の1リソース分を取り出す
function resourceBlock(logicalId) {
  const [, block = ''] = yml.split(`\n    ${logicalId}:\n`);
  return block.split(/\n {0,4}\S/)[0];
}

describe('serverless.yml OpsError detection (issue #522)', () => {
  it('finds the API functions', () => {
    expect(apiFunctions).toEqual(expect.arrayContaining(['getPlayers', 'getMatches', 'saveMatch']));
  });

  it.each(apiFunctions)('counts [OpsError] logs of %s', (name) => {
    const prefix = name[0].toUpperCase() + name.slice(1);
    const block = resourceBlock(`${prefix}OpsErrorMetricFilter`);

    expect(block).toContain('Type: AWS::Logs::MetricFilter');
    // ロググループ作成前にフィルタを作ると、デプロイが失敗する
    expect(block).toContain(`DependsOn: ${prefix}LogGroup\n`);
    expect(block).toContain(`FilterPattern: '"[OpsError]"'`);
    expect(block).toContain(`LogGroupName: /aws/lambda/\${self:service}-\${sls:stage}-${name}\n`);
    expect(block).toContain('MetricNamespace: ElectricChairArena');
    expect(block).toContain('MetricName: OpsErrorCount');
  });

  it('alarms on the metric via the existing topic', () => {
    const block = resourceBlock('OpsErrorAlarm');

    expect(block).toContain('Type: AWS::CloudWatch::Alarm');
    expect(block).toContain('Namespace: ElectricChairArena');
    expect(block).toContain('MetricName: OpsErrorCount');
    expect(block).toContain('Statistic: Sum');
    expect(block).toContain('Period: 300');
    expect(block).toContain('Threshold: 0\n');
    expect(block).toContain('ComparisonOperator: GreaterThanThreshold');
    expect(block).toContain('TreatMissingData: notBreaching');
    expect(block).toContain('- !Ref OpsAlertTopic');
  });
});
