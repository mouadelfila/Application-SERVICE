import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { AdminConfigStatus, AuthUser } from '../types/models';
import {
  fetchAdminStatus,
  loginAdmin,
  loginWithCredentials,
  registerWithCredentials,
  setupAdminPasscode,
} from '../services/api';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  adminStatus: AdminConfigStatus | null;
  refreshAdminStatus: () => Promise<void>;
  login: (
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; isAdmin?: boolean; error?: string }>;
  register: (payload: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  signInAsAdmin: (password: string) => Promise<{ ok: boolean; error?: string }>;
  claimAdminPassword: (password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [adminStatus, setAdminStatus] = useState<AdminConfigStatus | null>(null);

  const refreshAdminStatus = useCallback(async () => {
    try {
      const status = await fetchAdminStatus();
      setAdminStatus(status);
    } catch {
      // Ignore transient probe errors
    }
  }, []);

  useEffect(() => {
    void refreshAdminStatus();
  }, [refreshAdminStatus]);

  const login = useCallback(async (email: string, password: string) => {
    try {
      const result = await loginWithCredentials(email, password);
      setToken(result.token);
      setUser(result.user);
      return { ok: true, isAdmin: Boolean(result.user.isAdmin) };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Email ou mot de passe incorrect';
      return { ok: false, error: message };
    }
  }, []);

  const register = useCallback(
    async (payload: {
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      password: string;
    }) => {
      try {
        const result = await registerWithCredentials(payload);
        setToken(result.token);
        setUser(result.user);
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Erreur: Cet email existe peut-être déjà.';
        return { ok: false, error: message };
      }
    },
    [],
  );

  const signInAsAdmin = useCallback(async (password: string) => {
    try {
      const result = await loginAdmin(password);
      setToken(result.token);
      setUser(result.user);
      return { ok: true };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Mot de passe administrateur incorrect.';
      return { ok: false, error: message };
    }
  }, []);

  const claimAdminPassword = useCallback(
    async (password: string) => {
      try {
        const result = await setupAdminPasscode(password);
        setToken(result.token);
        setUser(result.user);
        await refreshAdminStatus();
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Impossible de configurer le mot de passe.';
        return { ok: false, error: message };
      }
    },
    [refreshAdminStatus],
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        adminStatus,
        refreshAdminStatus,
        login,
        register,
        signInAsAdmin,
        claimAdminPassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
