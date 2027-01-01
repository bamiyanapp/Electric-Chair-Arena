export type ChairVisualStatus =
  | 'SHOCKING' | 'HIGHLIGHTED' | 'TRAP_SET' | 'AI_TRAP_REVEALED'
  | 'PAST_SHOCKED' | 'PAST_SAFE' | 'UNAVAILABLE' | 'AVAILABLE';

export function getChairClassAndContent(status: ChairVisualStatus, chair: number) {
  switch (status) {
    case 'SHOCKING':
      return {
        chairClass: 'bg-red-600 border-2 border-red-900 text-white scale-125 shadow-lg shadow-red-500/50 z-20',
        chairContent: (
          <span className="relative flex h-full w-full items-center justify-center">
            <span className="absolute inline-flex h-full w-full animate-ping motion-reduce:animate-none rounded-full bg-red-400 opacity-75"></span>
            <span className="relative text-2xl">⚡💥</span>
          </span>
        )
      };
    case 'HIGHLIGHTED':
      return {
        chairClass: 'bg-yellow-400 border-2 border-yellow-600 text-yellow-950 scale-110 animate-pulse motion-reduce:animate-none shadow-md z-10',
        chairContent: (
          <span className="flex flex-col items-center justify-center leading-none">
            <span className="text-lg animate-bounce motion-reduce:animate-none">🤔</span>
            <span className="text-[10px] font-bold">#{chair}</span>
          </span>
        )
      };
    case 'TRAP_SET':
      return {
        chairClass: 'bg-yellow-400 border-2 border-yellow-600 text-yellow-950 scale-110 shadow-lg shadow-yellow-400/60 z-10',
        chairContent: (
          <span className="relative flex flex-col items-center justify-center leading-none">
            <span className="absolute inline-flex h-10 w-10 animate-ping motion-reduce:animate-none rounded-full bg-yellow-300 opacity-60"></span>
            <span className="relative text-lg animate-pulse motion-reduce:animate-none">⚡</span>
            <span className="relative text-[10px] font-bold">#{chair}</span>
          </span>
        )
      };
    case 'AI_TRAP_REVEALED':
      return {
        chairClass: 'bg-orange-500 border-2 border-orange-800 text-white scale-105 shadow-lg shadow-orange-500/50 z-20',
        chairContent: (
          <span className="flex flex-col items-center justify-center leading-none">
            <span className="text-lg">⚡</span>
            <span className="text-[9px] font-bold">#{chair}</span>
          </span>
        )
      };
    case 'PAST_SHOCKED':
      return {
        chairClass: 'bg-gradient-to-br from-red-500 to-red-700 border-2 border-red-950 text-white shadow-inner scale-95 opacity-90 cursor-not-allowed',
        chairContent: (
          <span className="flex flex-col items-center justify-center leading-none">
            <span className="text-lg drop-shadow">⚡</span>
            <span className="text-[9px] font-bold opacity-80">#{chair}</span>
          </span>
        )
      };
    case 'PAST_SAFE':
      return {
        chairClass: 'bg-gradient-to-br from-emerald-400 to-emerald-600 border-2 border-emerald-800 text-white shadow-inner scale-95 opacity-90 cursor-not-allowed',
        chairContent: (
          <span className="flex flex-col items-center justify-center leading-none">
            <span className="text-base drop-shadow">✅</span>
            <span className="text-[9px] font-bold opacity-80">#{chair}</span>
          </span>
        )
      };
    case 'AVAILABLE':
      return {
        chairClass: 'bg-blue-100 hover:bg-blue-200 hover:scale-110 border-2 border-blue-400 text-blue-800 shadow-md active:scale-95 cursor-pointer',
        chairContent: (
          <span className="flex flex-col items-center justify-center leading-none">
            <span className="text-lg">🪑</span>
            <span className="text-xs font-black">#{chair}</span>
          </span>
        )
      };
    default:
      return {
        chairClass: 'bg-gray-100 border border-gray-300 text-gray-400 cursor-not-allowed opacity-40',
        chairContent: <span className="text-xs font-bold">{chair}</span>
      };
  }
}
