import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'module';

const requireFromHere = createRequire(import.meta.url);
const { logOpsError, corsHeaders, errorResponse } = requireFromHere('./http.js');

afterEach(() => {
  delete process.env.ALLOWED_ORIGINS;
  vi.restoreAllMocks();
});

describe('http helpers (issue #528)', () => {
  it('returns the request origin when it is allowed', () => {
    expect(corsHeaders({ headers: { origin: 'https://bamiyanapp.github.io' } })).toEqual({
      'Access-Control-Allow-Origin': 'https://bamiyanapp.github.io',
      Vary: 'Origin',
    });
    expect(corsHeaders({ headers: { Origin: 'http://localhost:3000' } })['Access-Control-Allow-Origin'])
      .toBe('http://localhost:3000');
  });

  it('falls back to the first allowed origin for disallowed or missing origins', () => {
    expect(corsHeaders({ headers: { origin: 'https://evil.example' } })['Access-Control-Allow-Origin'])
      .toBe('https://bamiyanapp.github.io');
    expect(corsHeaders(null)['Access-Control-Allow-Origin']).toBe('https://bamiyanapp.github.io');
    expect(corsHeaders({})['Access-Control-Allow-Origin']).toBe('https://bamiyanapp.github.io');
  });

  it('honors the ALLOWED_ORIGINS environment override', () => {
    process.env.ALLOWED_ORIGINS = 'https://example.com, https://example.jp';
    expect(corsHeaders({ headers: { origin: 'https://example.jp' } })['Access-Control-Allow-Origin'])
      .toBe('https://example.jp');
    expect(corsHeaders({ headers: { origin: 'https://bamiyanapp.github.io' } })['Access-Control-Allow-Origin'])
      .toBe('https://example.com');
  });

  it('builds an error response without leaking internal details', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = errorResponse(500, 'Failed to load', 'loadPlayers', new Error('secret detail'), {
      headers: { origin: 'http://localhost:3000' },
    });
    expect(res.statusCode).toBe(500);
    expect(res.headers['Access-Control-Allow-Origin']).toBe('http://localhost:3000');
    const body = JSON.parse(res.body);
    expect(body.error).toBe('Failed to load');
    expect(body.requestId).toContain('loadPlayers-');
    expect(res.body).not.toContain('secret detail');
    expect(errorSpy).toHaveBeenCalled();
  });

  it('logs ops errors with the [OpsError] marker', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logOpsError('getPlayers', new Error('DynamoDB unavailable'));
    expect(errorSpy).toHaveBeenCalledWith(
      '[OpsError]',
      JSON.stringify({ operation: 'getPlayers', message: 'DynamoDB unavailable' })
    );
  });
});
