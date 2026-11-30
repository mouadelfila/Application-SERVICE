import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { registerChatRoutes } from './chatAgent.js';

const PORT = 3000;
const SUPABASE_URL = (
  process.env.SUPABASE_URL || 'https://nffuabmqclkzypcuzrdf.supabase.co/rest/v1'
).replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_KEY || '';
const USE_FALLBACK = !SUPABASE_KEY;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface ProductRecord {
  id: number;
  name: string;
  price: number;
  description: string;
  imageUrl: string;
  sku?: string;
  compareAtPrice?: number | null;
}

type OrderStatus = 'Pending' | 'Confirmed' | 'Shipped' | 'Delivered' | 'Refunded' | 'Cancelled';

interface TokenPayload {
  email: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  phone?: string;
  isAdmin: boolean;
  role: 'user' | 'admin';
  exp: number;
}

interface AuthedRequest extends Request {
  auth?: TokenPayload;
}

const VALID_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'Pending',
  'Confirmed',
  'Shipped',
  'Delivered',
  'Refunded',
  'Cancelled',
]);

const SUPABASE_STATUS_TO_UI: Record<string, OrderStatus> = {
  pending: 'Pending',
  paid: 'Confirmed',
  confirmed: 'Confirmed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
};

const UI_STATUS_TO_SUPABASE: Record<OrderStatus, string> = {
  Pending: 'pending',
  Confirmed: 'paid',
  Shipped: 'shipped',
  Delivered: 'delivered',
  Refunded: 'refunded',
  Cancelled: 'cancelled',
};

function mapSupabaseStatus(statusName?: string): OrderStatus {
  if (!statusName) return 'Pending';
  return SUPABASE_STATUS_TO_UI[statusName.trim().toLowerCase()] ?? 'Pending';
}

function nowPgTimestamp(): string {
  return new Date().toISOString().slice(0, 19);
}

// Produces a 58-char scrypt hash ("s1$<22-char-salt>$<32-char-hash>") fitting varchar(60)
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('base64url');
  const hash = crypto.scryptSync(password, salt, 24).toString('base64url');
  return `s1$${salt}$${hash}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (storedHash.startsWith('s1$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, keyB64] = parts;
    const derived = crypto.scryptSync(password, salt, 24);
    const keyBuf = Buffer.from(keyB64, 'base64url');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  }
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

let claimedAdminPasswordHash: string | null = null;

interface FallbackUserRecord {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string;
  passwordHash: string;
  isAdmin: boolean;
  createdAt: string;
}

interface FallbackOrderRecord {
  id: number;
  productId: number;
  productName: string;
  unitPrice: number;
  quantity: number;
  totalPrice: number;
  customerName: string;
  address: string;
  phone: string;
  status: OrderStatus;
  userEmail: string;
  createdAt: string;
}

let nextFallbackUserId = 2;
let nextFallbackProductId = 6;
let nextFallbackOrderId = 2;

const fallbackUsers: FallbackUserRecord[] = [
  {
    id: 1,
    email: 'client@exemple.com',
    firstName: 'Camille',
    lastName: 'Laurent',
    fullName: 'Camille Laurent',
    phone: '+33 6 12 34 56 78',
    passwordHash: hashPassword('client123'),
    isAdmin: false,
    createdAt: nowPgTimestamp(),
  },
];

const fallbackProducts: ProductRecord[] = [
  {
    id: 1,
    name: 'Casque Audio Studio',
    price: 79.99,
    description: 'Son haute fidélité',
    imageUrl: '/assets/aistudio/image_58bc32d1.png',
    sku: 'SKU-1001',
  },
  {
    id: 2,
    name: 'Montre Connectée Sport',
    price: 129.0,
    description: 'Suivi santé et GPS',
    imageUrl: '/assets/aistudio/image_63cd81d0.png',
    sku: 'SKU-1002',
  },
  {
    id: 3,
    name: 'Enceinte Bluetooth Compacte',
    price: 49.5,
    description: 'Autonomie 12 heures',
    imageUrl: '/assets/aistudio/image_84a41fea.png',
    sku: 'SKU-1003',
  },
  {
    id: 4,
    name: 'Clavier Mécanique Pro',
    price: 109.0,
    description: 'Switches tactiles',
    imageUrl: '/assets/aistudio/image_9193849c.png',
    sku: 'SKU-1004',
  },
  {
    id: 5,
    name: 'Sac à Dos Urbain',
    price: 64.0,
    description: 'Compartiment PC 16"',
    imageUrl: '/assets/aistudio/image_a666bb54.png',
    sku: 'SKU-1005',
  },
];

const fallbackOrders: FallbackOrderRecord[] = [
  {
    id: 1,
    productId: 1,
    productName: 'Casque Audio Studio',
    unitPrice: 79.99,
    quantity: 1,
    totalPrice: 79.99,
    customerName: 'Camille Laurent',
    address: '12 Rue de la République, Lyon',
    phone: '+33 6 12 34 56 78',
    status: 'Pending',
    userEmail: 'client@exemple.com',
    createdAt: nowPgTimestamp(),
  },
];

async function supabaseRequest<T>(
  tablePath: string,
  options: RequestInit = {},
): Promise<{ ok: true; data: T } | { ok: false; status: number; message: string; hint?: string }> {
  if (!SUPABASE_KEY) {
    return {
      ok: false,
      status: 503,
      message: 'SUPABASE_KEY non configurée dans les variables d’environnement.',
    };
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/${tablePath}`, {
      ...options,
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      const text = await res.text();
      let parsedHint: string | undefined;
      let parsedMsg = text || `HTTP ${res.status}`;
      try {
        const errJson = JSON.parse(text) as { message?: string; hint?: string };
        if (errJson.message) parsedMsg = errJson.message;
        if (errJson.hint) parsedHint = errJson.hint;
      } catch {
        // Keep raw text
      }
      return { ok: false, status: res.status, message: parsedMsg, hint: parsedHint };
    }
    const text = await res.text();
    const json = (text ? JSON.parse(text) : []) as T;
    return { ok: true, data: json };
  } catch (err) {
    return {
      ok: false,
      status: 503,
      message: err instanceof Error ? err.message : 'Erreur réseau Supabase',
    };
  }
}

async function insertWithAutoId<T>(
  tableName: string,
  row: Record<string, unknown>,
): Promise<{ ok: true; data: T[] } | { ok: false; status: number; message: string; hint?: string }> {
  const direct = await supabaseRequest<T[]>(tableName, {
    method: 'POST',
    body: JSON.stringify(row),
  });
  if (direct.ok) return direct;

  // If the imported table lacks a SERIAL/IDENTITY default or sequence permission, assign max(id)+1
  if (
    direct.message.includes('null value in column "id"') ||
    direct.message.includes('permission denied for sequence')
  ) {
    const maxRes = await supabaseRequest<Array<{ id: number }>>(
      `${tableName}?select=id&order=id.desc&limit=1`,
    );
    const nextId = maxRes.ok && maxRes.data[0] ? Number(maxRes.data[0].id) + 1 : 1;
    return supabaseRequest<T[]>(tableName, {
      method: 'POST',
      body: JSON.stringify({ id: nextId, ...row }),
    });
  }

  return direct;
}

function isSafeImageUrl(url: string): boolean {
  if (url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function hasUsersIsAdminColumn(): Promise<boolean> {
  if (USE_FALLBACK) return true;
  const probe = await supabaseRequest<Array<{ is_admin?: boolean }>>('users?select=is_admin&limit=1');
  return probe.ok;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const payload = token ? verifyToken(token) : null;
  if (!payload) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }
  req.auth = payload;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    void (async () => {
      if (req.auth?.role !== 'admin' || !req.auth?.isAdmin) {
        res.status(403).json({ error: 'Accès administrateur requis.' });
        return;
      }
      if (req.auth.email !== 'admin' && (await hasUsersIsAdminColumn())) {
        if (USE_FALLBACK) {
          const found = fallbackUsers.find((u) => u.email === req.auth?.email);
          if (!found?.isAdmin) {
            res.status(403).json({ error: 'Accès administrateur révoqué ou non autorisé.' });
            return;
          }
        } else {
          const check = await supabaseRequest<Array<{ is_admin: boolean }>>(
            `users?select=is_admin&email=eq.${encodeURIComponent(req.auth.email)}&limit=1`,
          );
          if (!check.ok || !check.data[0]?.is_admin) {
            res.status(403).json({ error: 'Accès administrateur révoqué ou non autorisé.' });
            return;
          }
        }
      }
      next();
    })();
  });
}

function verifyAdminPasscode(passcode: string): boolean {
  const envPasscode = process.env.ADMIN_PASSCODE;
  if (envPasscode && envPasscode.length > 0) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPasscode);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (claimedAdminPasswordHash) {
    return verifyPassword(passcode, claimedAdminPasswordHash);
  }
  return false;
}

async function createApp() {
  const app = express();
  const allowedOrigins = process.env.ALLOWED_ORIGIN
    ? process.env.ALLOWED_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
    : false;
  app.use(cors({ origin: allowedOrigins }));
  app.use(express.json());

  // Database connection status (cloud Supabase or in-memory fallback)
  app.get('/api/db-status', async (_req: Request, res: Response) => {
    if (USE_FALLBACK) {
      res.json({
        mode: 'sample-fallback',
        supabaseUrl: SUPABASE_URL,
        connected: true,
        schemaReachable: false,
        tableCount: 0,
        hasIsAdminColumn: true,
        reason: 'Mode démo en mémoire actif (SUPABASE_KEY non configurée).',
      });
      return;
    }

    const [schemaProbe, tableProbe, hasIsAdminColumn] = await Promise.all([
      supabaseRequest<{ paths?: Record<string, unknown> }>(''),
      supabaseRequest<unknown>('products?select=id&limit=1'),
      hasUsersIsAdminColumn(),
    ]);

    const tableCount = schemaProbe.ok
      ? Object.keys(schemaProbe.data.paths || {}).filter((p) => p !== '/').length
      : undefined;

    if (tableProbe.ok) {
      res.json({
        mode: 'supabase',
        supabaseUrl: SUPABASE_URL,
        connected: true,
        schemaReachable: schemaProbe.ok,
        tableCount,
        hasIsAdminColumn,
        reason: `Connecté à Supabase REST (${tableCount ?? 31} tables).`,
      });
      return;
    }

    const errHint = 'hint' in tableProbe ? tableProbe.hint : undefined;
    const errMsg = 'message' in tableProbe ? tableProbe.message : 'Erreur Supabase';

    res.json({
      mode: 'supabase',
      supabaseUrl: SUPABASE_URL,
      connected: false,
      schemaReachable: schemaProbe.ok,
      tableCount,
      hasIsAdminColumn,
      hint: errHint,
      reason: `Erreur Supabase : ${errMsg}`,
    });
  });

  // Admin status & first-run setup
  app.get('/api/admin/status', async (_req: Request, res: Response) => {
    const hasEnv = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.length > 0);
    const hasIsAdminColumn = await hasUsersIsAdminColumn();
    let hasDbAdmin = false;
    if (USE_FALLBACK) {
      hasDbAdmin = fallbackUsers.some((u) => u.isAdmin);
    } else if (hasIsAdminColumn) {
      const dbAdmin = await supabaseRequest<Array<{ id: number }>>(
        'users?select=id&is_admin=eq.true&limit=1',
      );
      hasDbAdmin = dbAdmin.ok && dbAdmin.data.length > 0;
    }

    const source = hasDbAdmin
      ? 'db'
      : hasEnv
        ? 'env'
        : claimedAdminPasswordHash
          ? 'claimed'
          : 'unclaimed';

    res.json({
      configured: hasDbAdmin || hasEnv || Boolean(claimedAdminPasswordHash),
      hasIsAdminColumn,
      source,
    });
  });

  app.post('/api/admin/setup', async (req: Request, res: Response) => {
    // Reject any authenticated non-admin user trying to claim admin access
    const authHeader = req.headers.authorization || '';
    const existingToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const existingAuth = existingToken ? verifyToken(existingToken) : null;
    if (existingAuth && !existingAuth.isAdmin) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }

    const hasEnv = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.length > 0);
    const hasIsAdminColumn = await hasUsersIsAdminColumn();
    if (USE_FALLBACK) {
      if (fallbackUsers.some((u) => u.isAdmin)) {
        res.status(409).json({
          error: 'Un administrateur existe déjà en base (is_admin = true). Connectez-vous avec ce compte.',
        });
        return;
      }
    } else if (hasIsAdminColumn) {
      const dbAdmin = await supabaseRequest<Array<{ id: number }>>(
        'users?select=id&is_admin=eq.true&limit=1',
      );
      if (dbAdmin.ok && dbAdmin.data.length > 0) {
        res.status(409).json({
          error: 'Un administrateur existe déjà en base (is_admin = true). Connectez-vous avec ce compte.',
        });
        return;
      }
    }

    if (hasEnv || claimedAdminPasswordHash) {
      res.status(409).json({ error: 'Le mot de passe administrateur est déjà configuré.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.trim().length < 6) {
      res.status(400).json({ error: 'Choisissez un mot de passe d’au moins 6 caractères.' });
      return;
    }
    claimedAdminPasswordHash = hashPassword(password);
    const adminUser = {
      email: 'admin',
      fullName: 'Administrateur',
      isAdmin: true,
      role: 'admin' as const,
    };
    const token = signToken(adminUser);
    res.status(201).json({
      token,
      user: adminUser,
    });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!verifyAdminPasscode(password)) {
      res.status(401).json({ error: 'Mot de passe administrateur incorrect.' });
      return;
    }
    const adminUser = {
      email: 'admin',
      fullName: 'Administrateur',
      isAdmin: true,
      role: 'admin' as const,
    };
    const token = signToken(adminUser);
    res.json({
      token,
      user: adminUser,
    });
  });

  // Cloud-only User Auth routes (Supabase public.users)
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const rawFirst = typeof req.body?.firstName === 'string' ? req.body.firstName.trim() : '';
    const rawLast = typeof req.body?.lastName === 'string' ? req.body.lastName.trim() : '';
    const rawFull = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 78) : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 26) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    let firstName = rawFirst.slice(0, 30);
    let lastName = rawLast.slice(0, 44);
    if ((!firstName || !lastName) && rawFull) {
      const [part1, ...rest] = rawFull.split(/\s+/);
      if (!firstName) firstName = (part1 || '').slice(0, 30);
      if (!lastName) lastName = rest.join(' ').slice(0, 44);
    }

    if (!firstName || !lastName || !email || !phone || !password) {
      res.status(400).json({ error: 'Veuillez remplir tous les champs (prénom, nom, email, téléphone, mot de passe).' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Veuillez saisir une adresse email valide.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères.' });
      return;
    }
    if (email === 'admin') {
      res.status(409).json({ error: 'Cet identifiant est réservé.' });
      return;
    }

    if (USE_FALLBACK) {
      if (fallbackUsers.some((u) => u.email === email)) {
        res.status(409).json({ error: 'Erreur: Cet email existe peut-être déjà.' });
        return;
      }
      const passwordHash = hashPassword(password);
      const timestamp = nowPgTimestamp();
      const fullName = `${firstName} ${lastName}`.trim();
      const newUser: FallbackUserRecord = {
        id: nextFallbackUserId++,
        email,
        firstName,
        lastName,
        fullName,
        phone,
        passwordHash,
        isAdmin: false,
        createdAt: timestamp,
      };
      fallbackUsers.unshift(newUser);
      const userPayload = {
        id: newUser.id,
        email,
        firstName,
        lastName,
        fullName,
        phone,
        isAdmin: false,
        role: 'user' as const,
      };
      const token = signToken(userPayload);
      res.status(201).json({ token, user: userPayload });
      return;
    }

    const existing = await supabaseRequest<Array<{ id: number }>>(
      `users?select=id&email=eq.${encodeURIComponent(email)}&limit=1`,
    );
    if (!existing.ok) {
      res.status(existing.status).json({ error: `Erreur Supabase : ${existing.message}` });
      return;
    }
    if (existing.data.length > 0) {
      res.status(409).json({ error: 'Erreur: Cet email existe peut-être déjà.' });
      return;
    }

    const hasIsAdminColumn = await hasUsersIsAdminColumn();
    const passwordHash = hashPassword(password);
    const timestamp = nowPgTimestamp();

    const inserted = await insertWithAutoId<{ id: number; email: string }>('users', {
      email,
      first_name: firstName,
      last_name: lastName,
      password_hash: passwordHash,
      phone,
      created_at: timestamp,
      updated_at: timestamp,
      ...(hasIsAdminColumn ? { is_admin: false } : {}),
    });

    if (!inserted.ok) {
      const msg =
        inserted.status === 409
          ? 'Erreur: Cet email existe peut-être déjà.'
          : `Erreur Supabase lors de l'inscription : ${inserted.message}`;
      res.status(inserted.status >= 400 ? inserted.status : 500).json({ error: msg });
      return;
    }

    const fullName = `${firstName} ${lastName}`.trim();
    const userPayload = {
      id: inserted.data[0]?.id,
      email,
      firstName,
      lastName,
      fullName,
      phone,
      isAdmin: false,
      role: 'user' as const,
    };
    const token = signToken(userPayload);
    res.status(201).json({
      token,
      user: userPayload,
    });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email ou mot de passe incorrect' });
      return;
    }

    if (email === 'admin') {
      if (verifyAdminPasscode(password)) {
        const adminUser = {
          email: 'admin',
          fullName: 'Administrateur',
          isAdmin: true,
          role: 'admin' as const,
        };
        const token = signToken(adminUser);
        res.json({
          token,
          user: adminUser,
        });
        return;
      }
      res.status(401).json({ error: 'Email ou mot de passe incorrect' });
      return;
    }

    if (USE_FALLBACK) {
      const row = fallbackUsers.find((u) => u.email === email);
      if (!row || !verifyPassword(password, row.passwordHash)) {
        res.status(401).json({ error: 'Email ou mot de passe incorrect' });
        return;
      }
      const role: 'user' | 'admin' = row.isAdmin ? 'admin' : 'user';
      const userPayload = {
        id: row.id,
        email: row.email,
        firstName: row.firstName,
        lastName: row.lastName,
        fullName: row.fullName,
        phone: row.phone || undefined,
        isAdmin: row.isAdmin,
        role,
      };
      const token = signToken(userPayload);
      res.json({ token, user: userPayload });
      return;
    }

    const hasIsAdminColumn = await hasUsersIsAdminColumn();
    const selectCols = hasIsAdminColumn
      ? 'id,email,first_name,last_name,phone,password_hash,is_admin'
      : 'id,email,first_name,last_name,phone,password_hash';

    const sb = await supabaseRequest<
      Array<{
        id: number;
        email: string;
        first_name: string;
        last_name: string;
        phone?: string;
        password_hash: string;
        is_admin?: boolean;
      }>
    >(`users?select=${selectCols}&email=eq.${encodeURIComponent(email)}&limit=1`);

    if (!sb.ok) {
      res.status(sb.status).json({ error: `Erreur Supabase : ${sb.message}` });
      return;
    }

    const row = sb.data[0];
    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Email ou mot de passe incorrect' });
      return;
    }

    const isAdmin = hasIsAdminColumn ? row.is_admin === true : false;
    const role: 'user' | 'admin' = isAdmin ? 'admin' : 'user';
    const fullName = `${row.first_name || ''} ${row.last_name || ''}`.trim() || row.email;
    const userPayload = {
      id: Number(row.id),
      email: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      fullName,
      phone: row.phone || undefined,
      isAdmin,
      role,
    };
    const token = signToken(userPayload);
    res.json({ token, user: userPayload });
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    if (USE_FALLBACK) {
      if (auth.email !== 'admin') {
        const found = fallbackUsers.find((u) => u.email === auth.email);
        if (found) {
          res.json({
            user: {
              ...auth,
              isAdmin: found.isAdmin,
              role: found.isAdmin ? 'admin' : 'user',
            },
          });
          return;
        }
      }
      res.json({ user: auth });
      return;
    }
    if (auth.email !== 'admin' && (await hasUsersIsAdminColumn())) {
      const sb = await supabaseRequest<Array<{ is_admin: boolean }>>(
        `users?select=is_admin&email=eq.${encodeURIComponent(auth.email)}&limit=1`,
      );
      if (sb.ok && sb.data[0]) {
        const isAdmin = sb.data[0].is_admin === true;
        res.json({
          user: {
            ...auth,
            isAdmin,
            role: isAdmin ? 'admin' : 'user',
          },
        });
        return;
      }
    }
    res.json({ user: auth });
  });

  // Products CRUD (Supabase or in-memory fallback)
  app.get('/api/products', async (_req: Request, res: Response) => {
    if (USE_FALLBACK) {
      const sorted = [...fallbackProducts].sort((a, b) => a.price - b.price);
      res.json({ products: sorted, source: 'sample-fallback' });
      return;
    }

    const sb = await supabaseRequest<
      Array<{
        id: number;
        name: string;
        price: number;
        description: string;
        sku?: string;
        compare_at_price?: number | null;
        is_active?: boolean;
        product_images?: Array<{ url: string; sort_order?: number }>;
      }>
    >(
      'products?select=id,name,price,description,sku,compare_at_price,is_active,product_images(url,sort_order)&order=price.asc',
    );

    if (!sb.ok) {
      res.status(sb.status).json({ error: `Erreur Supabase : ${sb.message}` });
      return;
    }

    const mapped: ProductRecord[] = sb.data
      .filter((row) => row.is_active !== false)
      .map((row) => {
        const imgs = [...(row.product_images || [])].sort(
          (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0),
        );
        return {
          id: Number(row.id),
          name: String(row.name),
          price: Number(row.price ?? 0),
          description: String(row.description ?? ''),
          sku: row.sku,
          compareAtPrice: row.compare_at_price ?? null,
          imageUrl: imgs[0]?.url || '',
        };
      });

    res.json({ products: mapped, source: 'supabase' });
  });

  app.post('/api/products', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 59) : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    const price = Number(req.body?.price);

    if (!name || !Number.isFinite(price) || price < 0) {
      res.status(400).json({ error: 'Nom et prix valide requis.' });
      return;
    }
    if (imageUrl && !isSafeImageUrl(imageUrl)) {
      res.status(400).json({ error: 'URL d’image invalide (http/https requis).' });
      return;
    }
    if (imageUrl && imageUrl.length > 38) {
      res.status(400).json({
        error: 'URL d’image trop longue (maximum 38 caractères dans Supabase product_images.url).',
      });
      return;
    }

    if (USE_FALLBACK) {
      const created: ProductRecord = {
        id: nextFallbackProductId++,
        name,
        price: Number(price.toFixed(2)),
        description: (description || 'Nouveau produit').slice(0, 25),
        imageUrl,
        sku: `SKU-${Date.now().toString(36).slice(-4).toUpperCase()}`,
      };
      fallbackProducts.push(created);
      res.status(201).json({ product: created, source: 'sample-fallback' });
      return;
    }

    const [brandsRes, catsRes] = await Promise.all([
      supabaseRequest<Array<{ id: number }>>('brands?select=id&limit=1'),
      supabaseRequest<Array<{ id: number }>>('categories?select=id&limit=1'),
    ]);
    const brandId = brandsRes.ok && brandsRes.data[0] ? brandsRes.data[0].id : 1;
    const categoryId = catsRes.ok && catsRes.data[0] ? catsRes.data[0].id : 1;

    const suffix = Date.now().toString(36).slice(-6).toUpperCase();
    const sku = `SKU-${suffix}`.slice(0, 12);
    const slug = `p-${suffix.toLowerCase()}`.slice(0, 10);

    const sb = await insertWithAutoId<{
      id: number;
      name: string;
      price: number;
      description: string;
    }>('products', {
      name,
      price,
      description: (description || 'Nouveau produit').slice(0, 25),
      sku,
      slug,
      brand_id: brandId,
      category_id: categoryId,
      is_active: true,
      created_at: nowPgTimestamp(),
    });

    if (!sb.ok || !sb.data[0]) {
      const msg = !sb.ok ? sb.message : 'Création échouée';
      res.status(!sb.ok && sb.status >= 400 ? sb.status : 500).json({
        error: `Erreur Supabase : ${msg}`,
      });
      return;
    }

    const createdRow = sb.data[0];
    if (imageUrl) {
      await insertWithAutoId('product_images', {
        product_id: createdRow.id,
        url: imageUrl,
        alt_text: name.slice(0, 15),
        sort_order: 1,
      });
    }

    res.status(201).json({
      product: {
        id: createdRow.id,
        name: createdRow.name,
        price: Number(createdRow.price),
        description: createdRow.description,
        imageUrl,
      },
      source: 'supabase',
    });
  });

  app.patch('/api/products/:id', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID produit invalide.' });
      return;
    }

    const updates: Partial<ProductRecord> = {};
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      updates.name = req.body.name.trim().slice(0, 59);
    }
    if (typeof req.body?.description === 'string') {
      updates.description = req.body.description.trim().slice(0, 25);
    }
    if (req.body?.price !== undefined) {
      const p = Number(req.body.price);
      if (!Number.isFinite(p) || p < 0) {
        res.status(400).json({ error: 'Prix invalide.' });
        return;
      }
      updates.price = Number(p.toFixed(2));
    }
    if (typeof req.body?.imageUrl === 'string') {
      const trimmedImg = req.body.imageUrl.trim();
      if (trimmedImg && !isSafeImageUrl(trimmedImg)) {
        res.status(400).json({ error: 'URL d’image invalide (http/https requis).' });
        return;
      }
      if (trimmedImg && trimmedImg.length > 38) {
        res.status(400).json({
          error: 'URL d’image trop longue (maximum 38 caractères dans Supabase product_images.url).',
        });
        return;
      }
      updates.imageUrl = trimmedImg;
    }

    if (USE_FALLBACK) {
      const idx = fallbackProducts.findIndex((p) => p.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Produit introuvable' });
        return;
      }
      fallbackProducts[idx] = {
        ...fallbackProducts[idx],
        ...(updates.name !== undefined ? { name: updates.name } : {}),
        ...(updates.price !== undefined ? { price: updates.price } : {}),
        ...(updates.description !== undefined ? { description: updates.description } : {}),
        ...(updates.imageUrl !== undefined ? { imageUrl: updates.imageUrl } : {}),
      };
      res.json({ product: fallbackProducts[idx], source: 'sample-fallback' });
      return;
    }

    const sb = await supabaseRequest<
      Array<{ id: number; name: string; price: number; description: string }>
    >(`products?id=eq.${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...(updates.name !== undefined ? { name: updates.name } : {}),
        ...(updates.price !== undefined ? { price: updates.price } : {}),
        ...(updates.description !== undefined ? { description: updates.description } : {}),
      }),
    });

    if (!sb.ok || !sb.data[0]) {
      const msg = !sb.ok ? sb.message : 'Produit introuvable';
      res.status(!sb.ok && sb.status >= 400 ? sb.status : 404).json({
        error: `Erreur Supabase : ${msg}`,
      });
      return;
    }

    if (updates.imageUrl) {
      const imgPatch = await supabaseRequest<Array<{ id: number }>>(
        `product_images?product_id=eq.${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ url: updates.imageUrl }),
        },
      );
      if (imgPatch.ok && imgPatch.data.length === 0) {
        await insertWithAutoId('product_images', {
          product_id: id,
          url: updates.imageUrl,
          alt_text: sb.data[0].name.slice(0, 15),
          sort_order: 1,
        });
      }
    }

    res.json({
      product: {
        id: sb.data[0].id,
        name: sb.data[0].name,
        price: Number(sb.data[0].price),
        description: sb.data[0].description,
        imageUrl: updates.imageUrl ?? '',
      },
      source: 'supabase',
    });
  });

  app.delete('/api/products/:id', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID produit invalide.' });
      return;
    }

    if (USE_FALLBACK) {
      const idx = fallbackProducts.findIndex((p) => p.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Produit introuvable.' });
        return;
      }
      fallbackProducts.splice(idx, 1);
      res.json({ deletedId: id, source: 'sample-fallback' });
      return;
    }

    const sb = await supabaseRequest<unknown[]>(`products?id=eq.${id}`, {
      method: 'DELETE',
    });

    if (sb.ok) {
      res.json({ deletedId: id, source: 'supabase' });
      return;
    }

    if (sb.status === 409) {
      const soft = await supabaseRequest<unknown[]>(`products?id=eq.${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: false }),
      });
      if (soft.ok) {
        res.json({ deletedId: id, softArchived: true, source: 'supabase' });
        return;
      }
    }

    res.status(sb.status >= 400 ? sb.status : 500).json({
      error: `Erreur Supabase : ${sb.message}`,
    });
  });

  // Orders routes (Supabase or in-memory fallback)
  app.get('/api/orders', requireAdmin, async (_req: AuthedRequest, res: Response) => {
    if (USE_FALLBACK) {
      res.json({ orders: fallbackOrders, source: 'sample-fallback' });
      return;
    }
    const sb = await supabaseRequest<
      Array<{
        id: number;
        total: number;
        created_at: string;
        order_statuses?: { status_name?: string };
        users?: { email?: string; first_name?: string; last_name?: string; phone?: string };
        order_items?: Array<{
          product_id: number;
          quantity: number;
          unit_price: number;
          products?: { name?: string };
        }>;
      }>
    >(
      'orders?select=id,total,created_at,order_statuses(status_name),users(email,first_name,last_name,phone),order_items(product_id,quantity,unit_price,products(name))&order=created_at.desc',
    );

    if (!sb.ok) {
      res.status(sb.status).json({ error: `Erreur Supabase : ${sb.message}` });
      return;
    }

    const mapped = sb.data.map((row) => {
      const items = row.order_items || [];
      const firstItem = items[0];
      const totalQty = items.reduce((sum, i) => sum + Number(i.quantity || 0), 0) || 1;
      const baseName = firstItem?.products?.name ?? 'Article';
      const productName = items.length > 1 ? `${baseName} (+${items.length - 1})` : baseName;
      const customerName = row.users
        ? `${row.users.first_name || ''} ${row.users.last_name || ''}`.trim() ||
          row.users.email ||
          'Client'
        : 'Client';
      return {
        id: Number(row.id),
        productId: firstItem?.product_id ?? 0,
        productName,
        unitPrice: Number(firstItem?.unit_price ?? row.total ?? 0),
        quantity: totalQty,
        totalPrice: Number(row.total ?? 0),
        customerName,
        address: 'Adresse client Supabase',
        phone: row.users?.phone || '',
        status: mapSupabaseStatus(row.order_statuses?.status_name),
        userEmail: row.users?.email || '',
        createdAt: row.created_at,
      };
    });

    res.json({ orders: mapped, source: 'supabase' });
  });

  app.post('/api/orders', requireAuth, async (req: AuthedRequest, res: Response) => {
    const productId = Number(req.body?.productId);
    const quantity = Number(req.body?.quantity ?? 1);
    const customerName =
      typeof req.body?.customerName === 'string' ? req.body.customerName.trim() : '';
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';

    if (
      !Number.isInteger(productId) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99 ||
      !customerName ||
      !address
    ) {
      res.status(400).json({ error: 'Remplissez les champs' });
      return;
    }

    if (USE_FALLBACK) {
      const product = fallbackProducts.find((p) => p.id === productId);
      if (!product) {
        res.status(404).json({ error: 'Produit introuvable.' });
        return;
      }
      const unitPrice = Number(product.price);
      const totalPrice = Number((unitPrice * quantity).toFixed(2));
      const createdAt = nowPgTimestamp();
      const order: FallbackOrderRecord = {
        id: nextFallbackOrderId++,
        productId: product.id,
        productName: product.name,
        unitPrice,
        quantity,
        totalPrice,
        customerName,
        address,
        phone,
        status: 'Pending',
        userEmail: req.auth?.email || '',
        createdAt,
      };
      fallbackOrders.unshift(order);
      res.status(201).json({ order, source: 'sample-fallback' });
      return;
    }

    const sbProd = await supabaseRequest<
      Array<{ id: number; name: string; price: number; description: string }>
    >(`products?select=id,name,price,description&id=eq.${productId}&limit=1`);

    if (!sbProd.ok) {
      res.status(sbProd.status).json({ error: `Erreur Supabase : ${sbProd.message}` });
      return;
    }

    const product = sbProd.data[0];
    if (!product) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }

    const unitPrice = Number(product.price);
    const totalPrice = Number((unitPrice * quantity).toFixed(2));
    const createdAt = nowPgTimestamp();

    const [statusRes, shipRes, countryRes, userRes] = await Promise.all([
      supabaseRequest<Array<{ id: number }>>('order_statuses?status_name=eq.pending&limit=1'),
      supabaseRequest<Array<{ id: number }>>('shipping_methods?select=id&limit=1'),
      supabaseRequest<Array<{ id: number }>>('countries?select=id&limit=1'),
      req.auth?.email && req.auth.email !== 'admin'
        ? supabaseRequest<Array<{ id: number }>>(
            `users?select=id&email=eq.${encodeURIComponent(req.auth.email)}&limit=1`,
          )
        : supabaseRequest<Array<{ id: number }>>('users?select=id&limit=1'),
    ]);

    const orderStatusId = statusRes.ok && statusRes.data[0] ? statusRes.data[0].id : 3;
    const shippingMethodId = shipRes.ok && shipRes.data[0] ? shipRes.data[0].id : 1;
    const countryId = countryRes.ok && countryRes.data[0] ? countryRes.data[0].id : 1;
    const userId = userRes.ok && userRes.data[0] ? userRes.data[0].id : null;

    if (userId === null) {
      res.status(400).json({ error: 'Compte utilisateur introuvable dans Supabase.' });
      return;
    }

    // Create shipping/billing address for this order
    const addrRes = await insertWithAutoId<{ id: number }>('addresses', {
      user_id: userId,
      street_address: address.slice(0, 101),
      city: 'Client',
      state_province: 'NA',
      postal_code: '00000',
      country_id: countryId,
      is_default_billing: false,
      is_default_shipping: false,
    });

    let addressId: number | null =
      addrRes.ok && addrRes.data[0] ? addrRes.data[0].id : null;

    if (addressId === null) {
      const fallbackAddr = await supabaseRequest<Array<{ id: number }>>(
        `addresses?select=id&user_id=eq.${userId}&limit=1`,
      );
      if (fallbackAddr.ok && fallbackAddr.data[0]) {
        addressId = fallbackAddr.data[0].id;
      } else {
        const anyAddr = await supabaseRequest<Array<{ id: number }>>(
          'addresses?select=id&limit=1',
        );
        addressId = anyAddr.ok && anyAddr.data[0] ? anyAddr.data[0].id : 1;
      }
    }

    const sb = await insertWithAutoId<{ id: number }>('orders', {
      user_id: userId,
      billing_address_id: addressId,
      shipping_address_id: addressId,
      shipping_method_id: shippingMethodId,
      order_status_id: orderStatusId,
      subtotal: totalPrice,
      tax_amount: 0,
      shipping_cost: 0,
      discount_amount: 0,
      total: totalPrice,
      created_at: createdAt,
    });

    if (!sb.ok || !sb.data[0]) {
      const msg = !sb.ok ? sb.message : 'Erreur création commande';
      res.status(!sb.ok && sb.status >= 400 ? sb.status : 500).json({
        error: `Erreur Supabase : ${msg}`,
      });
      return;
    }

    await insertWithAutoId('order_items', {
      order_id: sb.data[0].id,
      product_id: product.id,
      quantity,
      unit_price: unitPrice,
      discount_amount: 0,
      tax_amount: 0,
    });

    res.status(201).json({
      order: {
        id: sb.data[0].id,
        productId: product.id,
        productName: product.name,
        unitPrice,
        quantity,
        totalPrice,
        customerName,
        address,
        phone,
        status: 'Pending' as OrderStatus,
        userEmail: req.auth?.email || '',
        createdAt,
      },
      source: 'supabase',
    });
  });

  app.patch('/api/orders/:id', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const status = req.body?.status as OrderStatus;
    if (!Number.isInteger(id) || !VALID_ORDER_STATUSES.has(status)) {
      res.status(400).json({ error: 'Statut ou ID de commande invalide.' });
      return;
    }

    if (USE_FALLBACK) {
      const order = fallbackOrders.find((o) => o.id === id);
      if (!order) {
        res.status(404).json({ error: 'Commande introuvable.' });
        return;
      }
      order.status = status;
      res.json({ order: { id, status }, source: 'sample-fallback' });
      return;
    }

    const sbStatusName = UI_STATUS_TO_SUPABASE[status];
    const statusesRes = await supabaseRequest<Array<{ id: number; status_name: string }>>(
      `order_statuses?status_name=eq.${encodeURIComponent(sbStatusName)}&limit=1`,
    );

    if (!statusesRes.ok || !statusesRes.data[0]) {
      res.status(404).json({ error: 'Statut introuvable dans Supabase.' });
      return;
    }

    const sb = await supabaseRequest<unknown[]>(`orders?id=eq.${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ order_status_id: statusesRes.data[0].id }),
    });

    if (!sb.ok) {
      res.status(sb.status >= 400 ? sb.status : 500).json({
        error: `Erreur Supabase : ${sb.message}`,
      });
      return;
    }

    res.json({ order: { id, status }, source: 'supabase' });
  });

  // Users directory (Supabase or in-memory fallback, never exposing password_hash)
  app.get('/api/users', requireAdmin, async (_req: AuthedRequest, res: Response) => {
    if (USE_FALLBACK) {
      res.json({
        users: fallbackUsers.map((u) => ({
          id: u.id,
          email: u.email,
          firstName: u.firstName,
          lastName: u.lastName,
          fullName: u.fullName,
          phone: u.phone || undefined,
          isAdmin: u.isAdmin,
          role: (u.isAdmin ? 'admin' : 'user') as 'user' | 'admin',
          createdAt: u.createdAt,
        })),
        hasIsAdminColumn: true,
        source: 'sample-fallback',
      });
      return;
    }
    const hasIsAdminColumn = await hasUsersIsAdminColumn();
    const selectCols = hasIsAdminColumn
      ? 'id,email,first_name,last_name,phone,is_admin,created_at'
      : 'id,email,first_name,last_name,phone,created_at';

    const sb = await supabaseRequest<
      Array<{
        id: number;
        email: string;
        first_name: string;
        last_name: string;
        phone?: string;
        is_admin?: boolean;
        created_at: string;
      }>
    >(`users?select=${selectCols}&order=created_at.desc`);

    if (!sb.ok) {
      res.status(sb.status).json({ error: `Erreur Supabase : ${sb.message}` });
      return;
    }

    res.json({
      users: sb.data.map((u) => {
        const isAdmin = hasIsAdminColumn ? u.is_admin === true : false;
        return {
          id: Number(u.id),
          email: u.email,
          firstName: u.first_name,
          lastName: u.last_name,
          fullName: `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email,
          phone: u.phone || undefined,
          isAdmin,
          role: (isAdmin ? 'admin' : 'user') as 'user' | 'admin',
          createdAt: u.created_at,
        };
      }),
      hasIsAdminColumn,
      source: 'supabase',
    });
  });

  app.patch('/api/users/:id/admin', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const isAdmin = req.body?.isAdmin;
    if (!Number.isInteger(id) || id <= 0 || typeof isAdmin !== 'boolean') {
      res.status(400).json({ error: 'ID utilisateur ou statut isAdmin invalide.' });
      return;
    }

    if (USE_FALLBACK) {
      const target = fallbackUsers.find((u) => u.id === id);
      if (!target) {
        res.status(404).json({ error: 'Utilisateur introuvable.' });
        return;
      }
      if (!isAdmin && target.email === req.auth?.email) {
        res.status(400).json({
          error: 'Vous ne pouvez pas retirer vos propres droits administrateur.',
        });
        return;
      }
      target.isAdmin = isAdmin;
      res.json({ id, isAdmin });
      return;
    }

    if (!(await hasUsersIsAdminColumn())) {
      res.status(400).json({
        error: 'Colonne is_admin manquante dans Supabase public.users.',
      });
      return;
    }

    const targetRes = await supabaseRequest<Array<{ id: number; email: string }>>(
      `users?select=id,email&id=eq.${id}&limit=1`,
    );
    if (!targetRes.ok || !targetRes.data[0]) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }
    if (!isAdmin && targetRes.data[0].email === req.auth?.email) {
      res.status(400).json({
        error: 'Vous ne pouvez pas retirer vos propres droits administrateur.',
      });
      return;
    }

    const updated = await supabaseRequest<Array<{ id: number; is_admin: boolean }>>(
      `users?id=eq.${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ is_admin: isAdmin, updated_at: nowPgTimestamp() }),
      },
    );

    if (!updated.ok || !updated.data[0]) {
      const msg = !updated.ok ? updated.message : 'Mise à jour échouée';
      res.status(!updated.ok && updated.status >= 400 ? updated.status : 500).json({
        error: `Erreur Supabase : ${msg}`,
      });
      return;
    }

    res.json({ id, isAdmin: updated.data[0].is_admin === true });
  });

  registerChatRoutes(app, { requireAuth, supabaseRequest, useFallback: USE_FALLBACK, getFallbackSnapshot: () => ({ products: fallbackProducts, orders: fallbackOrders, users: fallbackUsers as unknown as Array<Record<string, unknown>> }) });

  // Frontend serving (Vite dev middleware or built dist/)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void createApp();
