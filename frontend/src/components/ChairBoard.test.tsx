import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { ChairBoard } from './ChairBoard';

describe('ChairBoard', () => {
  afterEach(cleanup);

  it('残っておらず、ログにも無い椅子は番号だけを表示する', () => {
    render(
      <ChairBoard
        remainingChairs={[2]}
        logs={[]}
        shockedChair={null}
        highlightedChair={null}
        isDisabled={(_chair, isAvailable) => !isAvailable}
        onChairClick={vi.fn()}
      />
    );
    const chair = screen.getByRole('button', { name: '椅子1番（選択済み）' }) as HTMLButtonElement;
    expect(chair.textContent).toBe('1');
    expect(chair.disabled).toBe(true);
  });
});
