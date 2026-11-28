import type { User } from '../types/models';

const USERS_STORAGE_KEY = 'app_service_users_v1';
const ADMIN_SESSION_KEY = 'app_service_admin_session_v1';

function readUsers(): User[] {
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as User[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeUsers(users: User[]): void {
  try {
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
  } catch {
    // Ignore storage quota errors
  }
}

export function getActiveSessionUser(): User | null {
  try {
    if (localStorage.getItem(ADMIN_SESSION_KEY) === 'true') {
      return {
        email: 'admin',
        fullName: 'admin',
        password: '',
        isLoggedIn: true,
      };
    }
  } catch {
    // Ignore
  }

  const users = readUsers();
  return users.find((u) => u.isLoggedIn) ?? null;
}

export function loginUser(email: string, password: string): User {
  if (email === 'admin' && password === 'admin') {
    try {
      localStorage.setItem(ADMIN_SESSION_KEY, 'true');
    } catch {
      // Ignore
    }
    return {
      email: 'admin',
      fullName: 'admin',
      password: '',
      isLoggedIn: true,
    };
  }

  const users = readUsers();
  const match = users.find((u) => u.email === email && u.password === password);
  if (!match) {
    throw new Error('Email ou mot de passe incorrect');
  }

  const updated = users.map((u) => ({
    ...u,
    isLoggedIn: u.email === email,
  }));
  writeUsers(updated);

  return { ...match, isLoggedIn: true };
}

export function registerUser(fullName: string, email: string, password: string): User {
  const trimmedEmail = email.trim();
  const users = readUsers();
  const exists = users.some((u) => u.email === trimmedEmail);
  if (exists || trimmedEmail === 'admin') {
    throw new Error('Erreur: Cet email existe peut-être déjà.');
  }

  const newUser: User = {
    email: trimmedEmail,
    fullName: fullName.trim(),
    password,
    isLoggedIn: true,
  };

  const updated = users.map((u) => ({ ...u, isLoggedIn: false })).concat(newUser);
  writeUsers(updated);
  return newUser;
}

export function logoutUser(): void {
  try {
    localStorage.removeItem(ADMIN_SESSION_KEY);
  } catch {
    // Ignore
  }
  const users = readUsers();
  const updated = users.map((u) => ({ ...u, isLoggedIn: false }));
  writeUsers(updated);
}
