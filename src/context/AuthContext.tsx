import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { User } from '../types/models';
import {
  getActiveSessionUser,
  loginUser,
  logoutUser,
  registerUser,
} from '../services/authStorage';

interface AuthContextValue {
  user: User | null;
  login: (email: string, password: string) => { ok: boolean; error?: string };
  register: (fullName: string, email: string, password: string) => { ok: boolean; error?: string };
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => getActiveSessionUser());

  const login = useCallback((email: string, password: string) => {
    try {
      const loggedInUser = loginUser(email, password);
      setUser(loggedInUser);
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Email ou mot de passe incorrect';
      return { ok: false, error: message };
    }
  }, []);

  const register = useCallback((fullName: string, email: string, password: string) => {
    try {
      const createdUser = registerUser(fullName, email, password);
      setUser(createdUser);
      return { ok: true };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erreur: Cet email existe peut-être déjà.';
      return { ok: false, error: message };
    }
  }, []);

  const logout = useCallback(() => {
    logoutUser();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, login, register, logout }}>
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
