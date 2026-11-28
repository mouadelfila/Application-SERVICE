import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';

const PORT = 3000;
const SUPABASE_URL = (
  process.env.SUPABASE_URL || 'https://nffuabmqclkzypcuzrdf.supabase.co/rest/v1'
).replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_KEY || '';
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
  fullName: string;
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

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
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

function isSafeImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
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
    if (req.auth?.role !== 'admin') {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }
    next();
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
  app.use(cors());
  app.use(express.json());

  // Database connection status (cloud-only Supabase)
  app.get('/api/db-status', async (_req: Request, res: Response) => {
    if (!SUPABASE_KEY) {
      res.json({
        mode: 'supabase',
        supabaseUrl: SUPABASE_URL,
        connected: false,
        schemaReachable: false,
        reason: 'SUPABASE_KEY manquante — configurez SUPABASE_KEY dans les secrets.',
      });
      return;
    }

    const [schemaProbe, tableProbe] = await Promise.all([
      supabaseRequest<{ paths?: Record<string, unknown> }>(''),
      supabaseRequest<unknown>('products?select=id&limit=1'),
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
      hint: errHint,
      reason: `Erreur Supabase : ${errMsg}`,
    });
  });

  // Admin status & first-run setup
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const hasEnv = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.length > 0);
    res.json({
      configured: hasEnv || Boolean(claimedAdminPasswordHash),
      source: hasEnv ? 'env' : claimedAdminPasswordHash ? 'claimed' : 'unclaimed',
    });
  });

  app.post('/api/admin/setup', (req: Request, res: Response) => {
    const hasEnv = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.length > 0);
    if (hasEnv || claimedAdminPasswordHash) {
      res.status(409).json({ error: 'Le mot de passe administrateur est déjà configuré.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.trim().length < 4) {
      res.status(400).json({ error: 'Choisissez un mot de passe d’au moins 4 caractères.' });
      return;
    }
    claimedAdminPasswordHash = hashPassword(password);
    const token = signToken({ email: 'admin', fullName: 'Administrateur', role: 'admin' });
    res.status(201).json({
      token,
      user: { email: 'admin', fullName: 'Administrateur', role: 'admin' },
    });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!verifyAdminPasscode(password)) {
      res.status(401).json({ error: 'Mot de passe administrateur incorrect.' });
      return;
    }
    const token = signToken({ email: 'admin', fullName: 'Administrateur', role: 'admin' });
    res.json({
      token,
      user: { email: 'admin', fullName: 'Administrateur', role: 'admin' },
    });
  });

  // Cloud-only User Auth routes (Supabase public.users)
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';

    if (!email || !password || !fullName) {
      res.status(400).json({ error: 'Veuillez remplir tous les champs.' });
      return;
    }
    if (email.toLowerCase() === 'admin') {
      res.status(409).json({ error: 'Cet identifiant est réservé.' });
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

    const passwordHash = hashPassword(password);
    const [firstName, ...restName] = fullName.split(/\s+/);
    const lastName = restName.join(' ') || '-';

    const inserted = await supabaseRequest<Array<{ id: number; email: string }>>('users', {
      method: 'POST',
      body: JSON.stringify({
        email,
        first_name: firstName,
        last_name: lastName,
        password_hash: passwordHash,
        phone: phone || null,
      }),
    });

    if (!inserted.ok) {
      const msg =
        inserted.status === 409
          ? 'Erreur: Cet email existe peut-être déjà.'
          : `Erreur Supabase lors de l'inscription : ${inserted.message}`;
      res.status(inserted.status >= 400 ? inserted.status : 500).json({ error: msg });
      return;
    }

    const token = signToken({ email, fullName, role: 'user' });
    res.status(201).json({
      token,
      user: { email, fullName, role: 'user' },
    });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email ou mot de passe incorrect' });
      return;
    }

    if (email === 'admin') {
      if (verifyAdminPasscode(password)) {
        const token = signToken({ email: 'admin', fullName: 'Administrateur', role: 'admin' });
        res.json({
          token,
          user: { email: 'admin', fullName: 'Administrateur', role: 'admin' },
        });
        return;
      }
      res.status(401).json({ error: 'Email ou mot de passe incorrect' });
      return;
    }

    const sb = await supabaseRequest<
      Array<{
        email: string;
        first_name: string;
        last_name: string;
        password_hash: string;
      }>
    >(`users?email=eq.${encodeURIComponent(email)}&limit=1`);

    if (!sb.ok) {
      res.status(sb.status).json({ error: `Erreur Supabase : ${sb.message}` });
      return;
    }

    const row = sb.data[0];
    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Email ou mot de passe incorrect' });
      return;
    }

    const fullName = `${row.first_name || ''} ${row.last_name || ''}`.trim() || row.email;
    const token = signToken({ email: row.email, fullName, role: 'user' });
    res.json({ token, user: { email: row.email, fullName, role: 'user' } });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: req.auth });
  });

  // Cloud-only Products CRUD (Supabase public.products + public.product_images)
  app.get('/api/products', async (_req: Request, res: Response) => {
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
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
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

    const slugBase = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const sku = `SKU-${Date.now().toString(36).toUpperCase()}`;

    const sb = await supabaseRequest<
      Array<{ id: number; name: string; price: number; description: string }>
    >('products', {
      method: 'POST',
      body: JSON.stringify({
        name,
        price,
        description,
        sku,
        slug: `${slugBase || 'product'}-${Date.now()}`,
        is_active: true,
      }),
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
      await supabaseRequest('product_images', {
        method: 'POST',
        body: JSON.stringify({
          product_id: createdRow.id,
          url: imageUrl,
          alt_text: name,
          sort_order: 0,
        }),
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
      updates.name = req.body.name.trim();
    }
    if (typeof req.body?.description === 'string') {
      updates.description = req.body.description.trim();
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
      updates.imageUrl = trimmedImg;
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
        await supabaseRequest('product_images', {
          method: 'POST',
          body: JSON.stringify({
            product_id: id,
            url: updates.imageUrl,
            alt_text: sb.data[0].name,
            sort_order: 0,
          }),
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

  // Cloud-only Orders routes (Supabase public.orders + order_items + order_statuses + users)
  app.get('/api/orders', requireAdmin, async (_req: AuthedRequest, res: Response) => {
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
    const createdAt = new Date().toISOString();

    const [statusRes, userRes] = await Promise.all([
      supabaseRequest<Array<{ id: number }>>('order_statuses?status_name=eq.pending&limit=1'),
      req.auth?.email
        ? supabaseRequest<Array<{ id: number }>>(
            `users?select=id&email=eq.${encodeURIComponent(req.auth.email)}&limit=1`,
          )
        : Promise.resolve({ ok: false as const, status: 404, message: 'No email' }),
    ]);

    const orderStatusId = statusRes.ok && statusRes.data[0] ? statusRes.data[0].id : 3;
    const userId = userRes.ok && userRes.data[0] ? userRes.data[0].id : null;

    const sb = await supabaseRequest<Array<{ id: number }>>('orders', {
      method: 'POST',
      body: JSON.stringify({
        ...(userId !== null ? { user_id: userId } : {}),
        order_status_id: orderStatusId,
        subtotal: totalPrice,
        tax_amount: 0,
        shipping_cost: 0,
        discount_amount: 0,
        total: totalPrice,
      }),
    });

    if (!sb.ok || !sb.data[0]) {
      const msg = !sb.ok ? sb.message : 'Erreur création commande';
      res.status(!sb.ok && sb.status >= 400 ? sb.status : 500).json({
        error: `Erreur Supabase : ${msg}`,
      });
      return;
    }

    await supabaseRequest('order_items', {
      method: 'POST',
      body: JSON.stringify({
        order_id: sb.data[0].id,
        product_id: product.id,
        quantity,
        unit_price: unitPrice,
        discount_amount: 0,
        tax_amount: 0,
      }),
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

  // Cloud-only Users directory (Supabase public.users, never exposing password_hash)
  app.get('/api/users', requireAdmin, async (_req: AuthedRequest, res: Response) => {
    const sb = await supabaseRequest<
      Array<{
        email: string;
        first_name: string;
        last_name: string;
        phone?: string;
        created_at: string;
      }>
    >('users?select=email,first_name,last_name,phone,created_at&order=created_at.desc');

    if (!sb.ok) {
      res.status(sb.status).json({ error: `Erreur Supabase : ${sb.message}` });
      return;
    }

    res.json({
      users: sb.data.map((u) => ({
        email: u.email,
        fullName: `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email,
        phone: u.phone || undefined,
        role: 'user' as const,
        createdAt: u.created_at,
      })),
      source: 'supabase',
    });
  });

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
