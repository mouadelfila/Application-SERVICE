import vm from 'node:vm';
import type { Express, NextFunction, Request, Response } from 'express';

export interface ChatTokenPayload {
  email: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  phone?: string;
  isAdmin: boolean;
  role: 'user' | 'admin';
  exp: number;
}

export interface ChatAuthedRequest extends Request {
  auth?: ChatTokenPayload;
}

export type SupabaseQueryFn = <T>(
  tablePath: string,
  options?: RequestInit,
) => Promise<{ ok: true; data: T } | { ok: false; status: number; message: string; hint?: string }>;

export interface ChatAgentDeps {
  requireAuth: (req: ChatAuthedRequest, res: Response, next: NextFunction) => void;
  supabaseRequest: SupabaseQueryFn;
  useFallback: boolean;
  getFallbackSnapshot: () => {
    products: unknown[];
    orders: unknown[];
    users: Array<Record<string, unknown>>;
  };
}

const USER_ALLOWED_TABLES = new Set([
  'products',
  'product_images',
  'brands',
  'categories',
  'product_attributes',
  'product_attribute_values',
  'product_reviews',
  'product_inventories',
  'orders',
  'order_items',
  'order_statuses',
  'shipments',
]);

const ADMIN_ALLOWED_TABLES = new Set([
  'products',
  'product_images',
  'brands',
  'categories',
  'product_attributes',
  'product_attribute_values',
  'product_reviews',
  'product_inventories',
  'orders',
  'order_items',
  'order_statuses',
  'payments',
  'payment_methods',
  'shipments',
  'shipping_methods',
  'users',
  'addresses',
  'countries',
  'discount_coupons',
  'order_returns',
  'return_reasons',
  'support_tickets',
  'support_messages',
  'warehouses',
  'suppliers',
  'audit_logs',
]);

async function resolveCurrentUserId(
  auth: ChatTokenPayload,
  deps: ChatAgentDeps,
): Promise<number | null> {
  if (deps.useFallback) {
    const snap = deps.getFallbackSnapshot();
    const match = snap.users.find(
      (u) => String(u.email || '').toLowerCase() === auth.email.toLowerCase(),
    );
    return typeof match?.id === 'number' ? match.id : null;
  }
  const res = await deps.supabaseRequest<Array<{ id: number }>>(
    `users?select=id&email=eq.${encodeURIComponent(auth.email)}&limit=1`,
  );
  return res.ok && res.data[0] ? Number(res.data[0].id) : null;
}

function createRoleGatedDbBridge(auth: ChatTokenPayload, deps: ChatAgentDeps) {
  const isAdmin = auth.role === 'admin' && auth.isAdmin;
  const allowedTables = isAdmin ? ADMIN_ALLOWED_TABLES : USER_ALLOWED_TABLES;
  let cachedUserId: number | null | undefined;
  let cachedUserOrderIds: number[] | null = null;

  return {
    async query(table: string, postgrestQuery = ''): Promise<Record<string, unknown>[]> {
      const cleanTable = String(table || '')
        .trim()
        .replace(/[^a-zA-Z0-9_]/g, '');

      if (!allowedTables.has(cleanTable)) {
        throw new Error(
          `Access denied: role "${auth.role}" is not permitted to query table "${cleanTable}".`,
        );
      }

      if (deps.useFallback) {
        const snap = deps.getFallbackSnapshot();
        if (cleanTable === 'products') return snap.products as Record<string, unknown>[];
        if (cleanTable === 'orders') {
          if (isAdmin) return snap.orders as Record<string, unknown>[];
          return (snap.orders as Array<Record<string, unknown>>).filter(
            (o) => String(o.userEmail || '').toLowerCase() === auth.email.toLowerCase(),
          );
        }
        if (cleanTable === 'users' && isAdmin) {
          return snap.users.map((u) => {
            const copy = { ...u };
            delete copy.passwordHash;
            delete copy.password_hash;
            return copy;
          });
        }
        return [];
      }

      const rawParams = new URLSearchParams(String(postgrestQuery ?? '').replace(/^\?+/, ''));

      // Enforce row-level ownership for regular customers on personal order tables
      if (!isAdmin && ['orders', 'order_items', 'shipments'].includes(cleanTable)) {
        if (cachedUserId === undefined) {
          cachedUserId = await resolveCurrentUserId(auth, deps);
        }
        if (cachedUserId === null) {
          return [];
        }

        if (cleanTable === 'orders') {
          rawParams.delete('user_id');
          rawParams.set('user_id', `eq.${cachedUserId}`);
        } else {
          if (cachedUserOrderIds === null) {
            const ordRes = await deps.supabaseRequest<Array<{ id: number }>>(
              `orders?select=id&user_id=eq.${cachedUserId}`,
            );
            cachedUserOrderIds = ordRes.ok ? ordRes.data.map((o) => Number(o.id)) : [];
          }
          if (cachedUserOrderIds.length === 0) return [];
          rawParams.delete('order_id');
          rawParams.set('order_id', `in.(${cachedUserOrderIds.join(',')})`);
        }
      }

      if (!rawParams.has('limit')) {
        rawParams.set('limit', isAdmin ? '5000' : '250');
      }

      const queryString = rawParams.toString();
      const path = queryString ? `${cleanTable}?${queryString}` : cleanTable;
      const res = await deps.supabaseRequest<Array<Record<string, unknown>>>(path, {
        method: 'GET',
      });

      if (!res.ok) {
        throw new Error(`PostgREST error on "${cleanTable}": ${res.message}`);
      }

      if (cleanTable === 'users') {
        return res.data.map((row) => {
          const copy = { ...row };
          delete copy.password_hash;
          return copy;
        });
      }

      return res.data;
    },
  };
}

async function runSandboxedScript(
  code: string,
  auth: ChatTokenPayload,
  deps: ChatAgentDeps,
): Promise<unknown> {
  const db = createRoleGatedDbBridge(auth, deps);

  const sandboxGlobals = {
    db,
    JSON,
    Math,
    Date,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Map,
    Set,
    Promise,
    console: {
      log: () => {},
      warn: () => {},
      error: () => {},
    },
  };

  const context = vm.createContext(sandboxGlobals);
  const wrappedSource = `(async () => {\n${code}\n})()`;

  const script = new vm.Script(wrappedSource, { filename: 'firebase-ai-query.js' });
  const executionPromise = script.runInContext(context, { timeout: 5000 }) as Promise<unknown>;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    setTimeout(() => reject(new Error('Script execution timed out after 8 seconds.')), 8000);
  });

  const rawResult = await Promise.race([executionPromise, timeoutPromise]);

  if (rawResult === undefined) {
    throw new Error('Script returned undefined. End your script with a `return` statement.');
  }

  const serialized = JSON.stringify(rawResult);
  if (serialized.length > 60_000) {
    return {
      truncated: true,
      note: 'Output exceeded 60KB. Aggregate or slice top results in your script.',
      preview: serialized.slice(0, 60_000),
    };
  }

  return rawResult;
}

export function registerChatRoutes(app: Express, deps: ChatAgentDeps): void {
  // Pure role-gated script execution sandbox for Firebase AI Logic
  app.post('/api/execute-script', deps.requireAuth, async (req: ChatAuthedRequest, res: Response) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const explanation =
      typeof req.body?.explanation === 'string' ? req.body.explanation.trim() : 'Database query';

    if (!code) {
      res.status(400).json({ error: 'Le code du script est requis.' });
      return;
    }

    const auth = req.auth!;

    try {
      const result = await runSandboxedScript(code, auth, deps);
      res.json({
        ok: true,
        explanation,
        role: auth.role,
        result,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      res.status(400).json({ error: errMsg });
    }
  });
}