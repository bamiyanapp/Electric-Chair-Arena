export function MuteToggleButton({ isMuted, onToggle }: { isMuted: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      aria-label={isMuted ? '効果音をオンにする' : '効果音をオフにする'}
      aria-pressed={isMuted}
      className="fixed top-2 right-2 z-40 w-10 h-10 flex items-center justify-center rounded-full bg-white shadow-md border border-gray-200 text-xl hover:bg-gray-50"
    >
      {isMuted ? '🔇' : '🔊'}
    </button>
  );
}
