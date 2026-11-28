import { ArrowLeft } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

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
  const location = useLocation();
  const { user } = useAuth();
  const isAdminRoute = location.pathname.startsWith('/admin');
  const isAdmin = Boolean(user?.isAdmin && user?.role === 'admin');

  return (
    <header className="sticky top-0 z-40 w-full bg-[#C2272C] text-white shadow-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        <div className="flex items-center gap-3 shrink-0">
          {canNavigateBack && (
            <button
              type="button"
              onClick={onBackClick}
              aria-label="Retour"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <Link to="/products" className="flex items-center shrink-0">
            <img
              src="/assets/awl.png"
              alt="Logo de Service"
              className="h-8 w-auto object-contain"
            />
          </Link>
        </div>

        <nav className="flex items-center gap-6 text-sm font-medium">
          <Link
            to="/products"
            className={`whitespace-nowrap shrink-0 transition-opacity hover:opacity-100 ${
              !isAdminRoute
                ? 'underline underline-offset-4 opacity-100'
                : 'opacity-85 hover:underline hover:underline-offset-4'
            }`}
          >
            Catalogue
          </Link>
          {isAdmin && (
            <Link
              to="/admin"
              className={`whitespace-nowrap shrink-0 transition-opacity hover:opacity-100 ${
                isAdminRoute
                  ? 'underline underline-offset-4 opacity-100'
                  : 'opacity-85 hover:underline hover:underline-offset-4'
              }`}
            >
              Admin
            </Link>
          )}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onLogoutClick}
            className="cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Logout
          </button>
        </div>
      </div>
    </header>
  );
}
