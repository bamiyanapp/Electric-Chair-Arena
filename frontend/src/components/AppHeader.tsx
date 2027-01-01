import formatBuildTime from '@/lib/formatBuildTime.js';

export function AppHeader({ onClick }: { onClick: () => void }) {
  return (
    <header className="text-center space-y-1 sm:space-y-2 cursor-pointer py-2 sm:py-4" onClick={onClick}>
      <img
        src={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/icon.png`}
        alt="Electric Chair Arena Icon"
        className="h-16 sm:h-20 w-auto object-contain mx-auto mb-2 sm:mb-3 drop-shadow-md rounded-2xl"
      />
      <h1 className="text-2xl sm:text-4xl font-bold text-gray-900 tracking-tight">Electric Chair Arena</h1>
      <p className="text-xs sm:text-sm text-gray-600">AIプレイヤー対戦シミュレーター</p>
      <p className="text-[10px] sm:text-xs text-gray-400">
        v{process.env.NEXT_PUBLIC_APP_VERSION} / 更新日時: {formatBuildTime(process.env.NEXT_PUBLIC_APP_BUILD_TIME ?? '')}
      </p>
    </header>
  );
}
