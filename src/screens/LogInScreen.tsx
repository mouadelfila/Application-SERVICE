import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function LogInScreen() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigate = useNavigate();
  const { user, login, adminStatus } = useAuth();
  const { showToast } = useToast();

  useEffect(() => {
    if (user) {
      navigate(user.role === 'admin' ? '/admin' : '/products', { replace: true });
    }
  }, [user, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorText(null);

    if (!username.trim() || !password) {
      const msg = 'Veuillez saisir votre identifiant et mot de passe.';
      setErrorText(msg);
      showToast(msg);
      return;
    }

    if (username.trim().toLowerCase() === 'admin' && adminStatus && !adminStatus.configured) {
      navigate('/admin');
      return;
    }

    setIsSubmitting(true);
    const result = await login(username.trim(), password);
    setIsSubmitting(false);

    if (result.ok) {
      navigate(username.trim().toLowerCase() === 'admin' ? '/admin' : '/products', {
        replace: true,
      });
    } else {
      const msg = result.error ?? 'Email ou mot de passe incorrect';
      setErrorText(msg);
      showToast(msg);
    }
  };

  return (
    <main className="flex min-h-screen w-full flex-col items-center justify-center bg-neutral-50 px-4 py-10">
      <div className="flex w-full max-w-md flex-col items-center rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8">
        <img
          src="/assets/app_logo.png"
          alt="Logo de Service"
          className="h-24 w-24 object-contain"
        />

        <div className="mt-6 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-black">WELCOME BACK</h1>
          <p className="mt-1 text-sm text-neutral-600">Log in to complete your journey</p>
        </div>

        {errorText && (
          <div
            role="alert"
            className="mt-5 w-full rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {errorText}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 w-full space-y-4">
          <div>
            <label
              htmlFor="login-username"
              className="mb-1.5 block text-sm font-medium text-neutral-700"
            >
              username
            </label>
            <input
              id="login-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="email@domain.com"
              autoComplete="username"
              className="h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-sm font-medium text-neutral-700"
            >
              password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="password"
                autoComplete="current-password"
                className="h-12 w-full rounded-lg border border-neutral-300 bg-white pr-11 pl-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                className="absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-neutral-500 hover:text-neutral-800"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-12 w-full cursor-pointer rounded-full bg-[#C2272C] text-sm font-semibold tracking-wide text-white transition-colors hover:bg-[#a62024] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2272C] disabled:opacity-60"
            >
              {isSubmitting ? 'LOGGING IN...' : 'LOG IN'}
            </button>
          </div>
        </form>

        <div className="mt-6 flex flex-col items-center gap-1 border-t border-neutral-100 pt-5 text-center w-full">
          <p className="text-sm text-neutral-600">you&apos;re new?</p>
          <button
            type="button"
            onClick={() => navigate('/signup')}
            className="cursor-pointer px-3 py-1.5 text-sm font-semibold text-[#C2272C] transition-colors hover:underline"
          >
            create your account
          </button>
          <Link
            to="/admin"
            className="mt-1 text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-800 hover:underline"
          >
            Accès Espace Admin
          </Link>
        </div>
      </div>
    </main>
  );
}
