import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ServiceWorkerUpdateNotifier from './ServiceWorkerUpdateNotifier';

function mockServiceWorker(controller: object | null) {
  const listeners: Record<string, () => void> = {};
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      controller,
      addEventListener: vi.fn((type: string, handler: () => void) => {
        listeners[type] = handler;
      }),
      removeEventListener: vi.fn(),
    },
  });
  return listeners;
}

afterEach(() => {
  // @ts-expect-error テスト用に差し込んだモックを取り除く
  delete navigator.serviceWorker;
});

describe('ServiceWorkerUpdateNotifier (issue #589)', () => {
  it('shows a reload banner when the controller changes after an update', () => {
    const listeners = mockServiceWorker({ scriptURL: 'https://example.com/sw.js' });
    render(<ServiceWorkerUpdateNotifier />);
    expect(screen.queryByRole('status')).toBeNull();

    act(() => listeners.controllerchange());
    expect(screen.getByRole('status').textContent).toContain('新しいバージョンがあります。');
    expect(screen.getByRole('button', { name: '再読み込み' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '更新通知を閉じる' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('does not show the banner on first install (no controller at load)', () => {
    const listeners = mockServiceWorker(null);
    render(<ServiceWorkerUpdateNotifier />);

    act(() => listeners.controllerchange());
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('does nothing when service workers are unsupported', () => {
    render(<ServiceWorkerUpdateNotifier />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('reloads on demand and removes the listener on unmount', () => {
    const listeners = mockServiceWorker({ scriptURL: 'https://example.com/sw.js' });
    const reload = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload },
    });
    const { unmount } = render(<ServiceWorkerUpdateNotifier />);
    act(() => listeners.controllerchange());
    fireEvent.click(screen.getByRole('button', { name: '再読み込み' }));
    expect(reload).toHaveBeenCalledTimes(1);
    unmount();
    expect(navigator.serviceWorker.removeEventListener).toHaveBeenCalledWith(
      'controllerchange',
      expect.any(Function),
    );
  });
});
