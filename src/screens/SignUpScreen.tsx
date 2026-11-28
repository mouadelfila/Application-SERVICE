import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function SignUpScreen() {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigate = useNavigate();
  const { register } = useAuth();
  const { showToast } = useToast();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorText(null);

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanEmail = email.trim();
    const cleanPhone = phone.trim();

    if (!cleanFirst || !cleanLast || !cleanEmail || !cleanPhone || !password) {
      const msg = 'Veuillez remplir tous les champs.';
      setErrorText(msg);
      showToast(msg);
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      const msg = 'Veuillez saisir une adresse email valide.';
      setErrorText(msg);
      showToast(msg);
      return;
    }

    if (password.length < 6) {
      const msg = 'Le mot de passe doit contenir au moins 6 caractères.';
      setErrorText(msg);
      showToast(msg);
      return;
    }

    setIsSubmitting(true);
    const result = await register({
      firstName: cleanFirst,
      lastName: cleanLast,
      email: cleanEmail,
      phone: cleanPhone,
      password,
    });
    setIsSubmitting(false);

    if (result.ok) {
      showToast('Compte créé, connexion...');
      navigate('/products', { replace: true });
    } else {
      const msg = result.error ?? 'Erreur: Cet email existe peut-être déjà.';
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

        <h1 className="mt-6 text-center text-2xl font-bold tracking-tight text-black">
          CREATE AN ACCOUNT
        </h1>

        {errorText && (
          <div
            role="alert"
            className="mt-5 w-full rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {errorText}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 w-full space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="signup-firstname"
                className="mb-1.5 block text-sm font-medium text-neutral-700"
              >
                Prénom
              </label>
              <input
                id="signup-firstname"
                type="text"
                required
                maxLength={30}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Prénom"
                autoComplete="given-name"
                className="h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
              />
            </div>

            <div>
              <label
                htmlFor="signup-lastname"
                className="mb-1.5 block text-sm font-medium text-neutral-700"
              >
                Nom
              </label>
              <input
                id="signup-lastname"
                type="text"
                required
                maxLength={44}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Nom"
                autoComplete="family-name"
                className="h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="signup-email"
              className="mb-1.5 block text-sm font-medium text-neutral-700"
            >
              Email
            </label>
            <input
              id="signup-email"
              type="email"
              required
              maxLength={78}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nom@exemple.com"
              autoComplete="email"
              className="h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
            />
          </div>

          <div>
            <label
              htmlFor="signup-phone"
              className="mb-1.5 block text-sm font-medium text-neutral-700"
            >
              Téléphone
            </label>
            <input
              id="signup-phone"
              type="tel"
              required
              maxLength={26}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+212 600 000 000"
              autoComplete="tel"
              className="h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
            />
          </div>

          <div>
            <label
              htmlFor="signup-password"
              className="mb-1.5 block text-sm font-medium text-neutral-700"
            >
              Mot de passe
            </label>
            <div className="relative">
              <input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 caractères"
                autoComplete="new-password"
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
              {isSubmitting ? 'CREATING...' : 'CREATE AN ACCOUNT'}
            </button>
          </div>
        </form>

        <div className="mt-6 border-t border-neutral-100 pt-5 text-center w-full">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="cursor-pointer px-3 py-1.5 text-sm font-medium text-[#C2272C] transition-colors hover:underline"
          >
            Already have an account? Log in
          </button>
        </div>
      </div>
    </main>
  );
}
