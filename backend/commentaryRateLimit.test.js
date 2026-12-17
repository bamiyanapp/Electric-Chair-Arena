import { describe, it, expect, vi, afterEach } from 'vitest';
import { incrementCommentaryCounter } from './commentaryRateLimit.js';

class FakeUpdateCommand {
  constructor(input) {
    this.input = input;
  }
}

afterEach(() => {
  delete process.env.COMMENTARY_DAILY_LIMIT;
});

describe('commentaryRateLimit (issue #524)', () => {
  it('increments the global daily counter with a conditional update', async () => {
    const send = vi.fn(async () => ({}));
    const allowed = await incrementCommentaryCounter({
      docClient: { send },
      UpdateCommand: FakeUpdateCommand,
      tableName: 'rate-limit-table',
    });

    expect(allowed).toBe(true);
    const command = send.mock.calls[0][0];
    expect(command.input.TableName).toBe('rate-limit-table');
    expect(command.input.Key.key).toMatch(/^commentary#global#\d{4}-\d{2}-\d{2}$/);
    expect(command.input.ExpressionAttributeValues[':limit']).toBe(500);
  });

  it('returns false when the daily limit has been reached', async () => {
    const send = vi.fn(async () => {
      throw Object.assign(new Error('conditional check failed'), {
        name: 'ConditionalCheckFailedException',
      });
    });
    const allowed = await incrementCommentaryCounter({
      docClient: { send },
      UpdateCommand: FakeUpdateCommand,
      tableName: 'rate-limit-table',
    });
    expect(allowed).toBe(false);
  });

  it('honours COMMENTARY_DAILY_LIMIT and rethrows other errors', async () => {
    process.env.COMMENTARY_DAILY_LIMIT = '10';
    const send = vi.fn(async () => {
      throw new Error('DynamoDB unavailable');
    });
    await expect(incrementCommentaryCounter({
      docClient: { send },
      UpdateCommand: FakeUpdateCommand,
      tableName: 'rate-limit-table',
    })).rejects.toThrow('DynamoDB unavailable');
    expect(send.mock.calls[0][0].input.ExpressionAttributeValues[':limit']).toBe(10);
  });
});
