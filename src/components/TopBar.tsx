import { Camera, Square } from 'lucide-react';
import type { AppTab } from '../types/squat';

interface TopBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  isCameraActive: boolean;
  isCameraLoading: boolean;
  onToggleCamera: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'live', label: 'Live Check' },
  { id: 'guide', label: 'Form Guide' },
  { id: 'history', label: 'History' },
];

export function TopBar({
  activeTab,
  onTabChange,
  isCameraActive,
  isCameraLoading,
  onToggleCamera,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-2 px-3 sm:gap-8 sm:px-6">
        <button
          type="button"
          onClick={() => onTabChange('live')}
          className="text-base sm:text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer hover:text-white transition-colors"
        >
          FormRig
        </button>

        <nav aria-label="Primary navigation" className="flex items-center gap-3 sm:gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-4 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? 'text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onToggleCamera}
          disabled={isCameraLoading}
          aria-label={isCameraActive ? 'Stop Camera' : 'Start Camera'}
          className={`inline-flex h-8 sm:h-9 items-center gap-1.5 sm:gap-2 rounded-md px-2.5 sm:px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
            isCameraActive
              ? 'bg-risk/15 text-risk border border-risk/40 hover:bg-risk/25'
              : 'bg-accent text-[#06131E] hover:bg-[#5CCBF9]'
          }`}
        >
          {isCameraActive ? (
            <>
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span className="hidden sm:inline">Stop Camera</span>
              <span className="sm:hidden">Stop</span>
            </>
          ) : (
            <>
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                {isCameraLoading ? 'Opening...' : 'Start Camera'}
              </span>
              <span className="sm:hidden">{isCameraLoading ? '...' : 'Cam'}</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
