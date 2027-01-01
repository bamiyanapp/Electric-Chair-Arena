import React from 'react';

// モーダルダイアログ（issue #531）。ネイティブの<dialog>とshowModal()が
// 使える環境では、フォーカスの閉じ込め・Escでのクローズ・背面の不活性化を
// ブラウザに任せる。使えない環境（古いブラウザ・jsdom等）では、
// role="dialog"のdivへフォールバックし、EscとTabの閉じ込めを自前で行う。
// 閉じた時は、開く前にフォーカスがあった要素へ戻す。
export function Modal({
  labelledBy,
  onClose,
  children,
}: {
  labelledBy: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const dialogRef = React.useRef<HTMLDialogElement | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const supportsNativeDialog =
    typeof HTMLDialogElement !== 'undefined' &&
    typeof HTMLDialogElement.prototype.showModal === 'function';

  React.useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    if (supportsNativeDialog && dialog && !dialog.open) {
      dialog.showModal();
    }
    const container = dialog || containerRef.current;
    const firstFocusable = container?.querySelector<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    (firstFocusable || container)?.focus();
    return () => {
      // 開いたままだと背面が不活性でフォーカスを戻せない。StrictModeの
      // 二重実行では、次の実行がダイアログ内の要素を戻り先として記録してしまう。
      dialog?.close();
      previouslyFocused?.focus?.();
    };
  }, [supportsNativeDialog]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (supportsNativeDialog) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== 'Tab') return;
    const focusable = Array.from(
      containerRef.current?.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      ) || []
    ).filter((el) => !el.hasAttribute('disabled'));
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  if (supportsNativeDialog) {
    return (
      <dialog
        ref={dialogRef}
        aria-labelledby={labelledBy}
        onCancel={(e) => {
          e.preventDefault();
          onClose();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) onClose();
        }}
        className="m-auto rounded-xl bg-transparent p-0 backdrop:bg-black/50"
      >
        {children}
      </dialog>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
