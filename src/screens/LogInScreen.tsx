import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function LogInScreen() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const navigate = useNavigate();
  const { user, login } = useAuth();
  const { showToast } = useToast();

  useEffect(() => {
    if (user) {
      navigate('/products', { replace: true });
    }
  }, [user, navigate]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const result = login(username.trim(), password);
    if (result.ok) {
      navigate('/products', { replace: true });
    } else {
      showToast(result.error ?? 'Email ou mot de passe incorrect');
    }
  };

  return (
    <main className="flex min-h-screen w-full flex-col items-center justify-between bg-white px-6 py-10">
      <div className="flex w-full max-w-md flex-col items-center pt-4">
        <img
          src="/assets/app_logo.png"
          alt="Logo de Service"
          className="h-[120px] w-[120px] object-contain"
        />

        <div className="mt-10 text-center">
          <h1 className="text-[28px] font-semibold tracking-tight text-black">
            WELCOME BACK
          </h1>
          <p className="mt-1 text-base text-neutral-600">
            Log in to complete your journey
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-8 w-full space-y-4">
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
              placeholder="username"
              autoComplete="username"
              className="h-13 w-full rounded-lg border border-neutral-400 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-sm font-medium text-neutral-700"
            >
              password
            </label>
            <input
              id="login-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="password"
              autoComplete="current-password"
              className="h-13 w-full rounded-lg border border-neutral-400 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
            />
          </div>

          <div className="pt-4">
            <button
              type="submit"
              className="h-14 w-full cursor-pointer rounded-full bg-[#C2272C] text-sm font-semibold tracking-wide text-white transition-colors hover:bg-[#a62024] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2272C]"
            >
              LOG IN
            </button>
          </div>
        </form>
      </div>

      <div className="mt-10 flex flex-col items-center gap-1 pb-2 text-center">
        <p className="text-sm text-neutral-700">you&apos;re new?</p>
        <button
          type="button"
          onClick={() => navigate('/signup')}
          className="cursor-pointer px-3 py-2 text-sm font-semibold text-[#C2272C] transition-colors hover:underline"
        >
          create your account
        </button>
      </div>
    </main>
  );
}
