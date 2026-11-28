import { ArrowLeft } from 'lucide-react';

interface ServiceTopBarProps {
  canNavigateBack: boolean;
  onBackClick?: () => void;
  onLogoutClick: () => void;
}

export function ServiceTopBar({
  canNavigateBack,
  onBackClick,
  onLogoutClick,
}: ServiceTopBarProps) {
  return (
    <header className="sticky top-0 z-40 w-full bg-[#C2272C] text-white shadow-sm">
      <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4">
        <div className="flex items-center gap-3">
          {canNavigateBack && (
            <button
              type="button"
              onClick={onBackClick}
              aria-label="Retour"
              className="flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <img
            src="/assets/awl.png"
            alt="Logo de Service"
            className="h-9 w-auto object-contain"
          />
        </div>

        <button
          type="button"
          onClick={onLogoutClick}
          className="shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Logout
        </button>
      </div>
    </header>
  );
}
