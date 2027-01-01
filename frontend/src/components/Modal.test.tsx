import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Modal } from './Modal';

// jsdomにはshowModal()が無いため、ネイティブ<dialog>の経路はスタブを入れて検証する。
describe('Modal（ネイティブ<dialog>が使える環境）', () => {
  const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
  const original = { showModal: proto.showModal, close: proto.close };
  const showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  const close = vi.fn();

  beforeEach(() => {
    showModal.mockClear();
    close.mockClear();
    proto.showModal = showModal;
    proto.close = close;
  });

  afterEach(() => {
    cleanup();
    proto.showModal = original.showModal;
    proto.close = original.close;
  });

  const renderModal = (onClose: () => void) =>
    render(
      <Modal labelledBy="title" onClose={onClose}>
        <h3 id="title">見出し</h3>
        <button>中のボタン</button>
      </Modal>
    );

  it('showModal()で開き、閉じる時にclose()を呼ぶ', () => {
    const { unmount } = renderModal(vi.fn());
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByText('中のボタン'));
    unmount();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('Esc（cancelイベント）と背面のクリックでonCloseを呼び、中身のクリックでは呼ばない', () => {
    const onClose = vi.fn();
    const { container } = renderModal(onClose);
    const dialog = container.querySelector('dialog')!;

    fireEvent.click(screen.getByText('見出し'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
