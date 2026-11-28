import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function SignUpScreen() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const navigate = useNavigate();
  const { register } = useAuth();
  const { showToast } = useToast();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      showToast('Veuillez remplir tous les champs');
      return;
    }

    const result = register(username.trim(), username.trim(), password);
    if (result.ok) {
      showToast('Compte créé, connexion...');
      navigate('/products', { replace: true });
    } else {
      showToast(result.error ?? 'Erreur: Cet email existe peut-être déjà.');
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

        <h1 className="mt-10 text-center text-[28px] font-semibold tracking-tight text-black">
          CREATE AN ACCOUNT
        </h1>

        <form onSubmit={handleSubmit} className="mt-8 w-full space-y-4">
          <div>
            <label
              htmlFor="signup-username"
              className="mb-1.5 block text-sm font-medium text-neutral-700"
            >
              username
            </label>
            <input
              id="signup-username"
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
              htmlFor="signup-password"
              className="mb-1.5 block text-sm font-medium text-neutral-700"
            >
              password
            </label>
            <input
              id="signup-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="password"
              autoComplete="new-password"
              className="h-13 w-full rounded-lg border border-neutral-400 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
            />
          </div>

          <div className="pt-4">
            <button
              type="submit"
              className="h-14 w-full cursor-pointer rounded-full bg-[#C2272C] text-sm font-semibold tracking-wide text-white transition-colors hover:bg-[#a62024] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2272C]"
            >
              CREATE AN ACCOUNT
            </button>
          </div>
        </form>
      </div>

      <div className="mt-10 pb-2 text-center">
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="cursor-pointer px-3 py-2 text-sm font-medium text-[#C2272C] transition-colors hover:underline"
        >
          Already have an account? Log in
        </button>
      </div>
    </main>
  );
}
