import crypto from 'node:crypto';
import vm from 'node:vm';
import type { Express, NextFunction, Request, Response } from 'express';
import { GoogleGenAI, Type, type Content, type FunctionDeclaration } from '@google/genai';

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

interface UserChatSession {
  sessionKey: string;
  userEmail: string;
  role: 'user' | 'admin';
  history: Content[];
  lastTotalTokens: number;
  updatedAt: number;
}

type GenerateContentParams = Parameters<GoogleGenAI['models']['generateContent']>[0];

const MAX_CONTEXT_TOKENS = 1_048_576;
const PRUNE_THRESHOLD_TOKENS = 880_000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const MAX_TOOL_ROUNDS = 4;
const RETRY_DELAYS_MS = [1500, 3000, 5000];

// Strict per-user isolated session store (never shared across users)
const userSessions = new Map<string, UserChatSession>();

setInterval(() => {
  const now = Date.now();
  for (const [key, session] of userSessions.entries()) {
    if (now - session.updatedAt > SESSION_TTL_MS) {
      userSessions.delete(key);
    }
  }
}, 1000 * 60 * 30).unref();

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

const SCHEMA_REFERENCE = `
PostgreSQL / Supabase PostgREST Tables:
- products(id, brand_id, category_id, compare_at_price, created_at, description, is_active, name, price, sku, slug)
- product_images(id, alt_text, product_id, sort_order, url)
- brands(id, description, logo_url, name)
- categories(id, description, name, parent_category_id, slug)
- product_attributes(id, name, type)
- product_attribute_values(id, attribute_id, product_id, value)
- product_reviews(id, comment, created_at, product_id, rating, title, user_id)
- product_inventories(id, product_id, quantity_on_hand, quantity_reserved, reorder_level, warehouse_id)
- orders(id, billing_address_id, coupon_id, created_at, discount_amount, order_status_id, shipping_address_id, shipping_cost, shipping_method_id, subtotal, tax_amount, total, user_id)
- order_items(id, discount_amount, order_id, product_id, quantity, tax_amount, unit_price)
- order_statuses(id, description, status_name)
- payments(id, amount, order_id, payment_method_id, processed_at, status, transaction_reference)
- payment_methods(id, name)
- shipments(id, delivered_at, order_id, shipped_at, tracking_number)
- shipping_methods(id, base_cost, carrier, estimated_days, name)
- users(id, created_at, email, first_name, last_name, phone, updated_at, is_admin)
- addresses(id, city, country_id, extended_address, is_default_billing, is_default_shipping, postal_code, state_province, street_address, user_id)
- countries(id, code, name)
- discount_coupons(id, code, discount_type, discount_value, ends_at, is_active, min_purchase_amount, starts_at)
- order_returns(id, order_item_id, processed_at, quantity, reason_id, requested_at, status)
- return_reasons(id, reason_text)
- support_tickets(id, created_at, priority, status, subject, user_id)
- support_messages(id, message, sender_type, sent_at, ticket_id)
- warehouses(id, address, city, country_id, name)
- suppliers(id, contact_name, email, name, phone, website)
- audit_logs(id, action, performed_at, record_id, table_affected, user_id)
`.trim();

const executeDbScriptDeclaration: FunctionDeclaration = {
  name: 'execute_db_script',
  description:
    'Executes an async read-only JavaScript data-query and processing script locally against the store database via `await db.query(tableName, postgrestQuery)` and returns the JSON result.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      explanation: {
        type: Type.STRING,
        description: 'Brief explanation of what data this script queries and computes.',
      },
      code: {
        type: Type.STRING,
        description:
          'Async JavaScript body using `await db.query(table, query)` (e.g. `const products = await db.query("products", "select=id,name,price,description&is_active=eq.true"); return products.filter(...);`). Must end with a `return` statement.',
      },
    },
    required: ['explanation', 'code'],
  },
};

function buildSystemInstruction(auth: ChatTokenPayload): string {
  const nowIso = new Date().toISOString();
  const sharedScriptRules = `
Current Server UTC Date/Time: ${nowIso}

Response Style & Presentation Rules:
- Write natural, polished, conversational responses like ChatGPT or Google Gemini.
- Lead directly with a clear 1-2 sentence summary answering the user's question first.
- Format dates cleanly in human-readable form (e.g., "Nov 28, 2026" or "28 nov. 2026")—never dump raw ISO strings like "2026-11-28T23:31:33Z" or internal database table/column names (such as \`order_items\` or \`order_status_id\`) in your final reply.
- Keep Markdown tables compact (maximum 3 to 4 concise columns) so they fit cleanly in a chat window without clutter.
- Respond in the same language as the user's message (French or English).

Local Script Execution Rules:
- You have access to the tool \`execute_db_script\`. Inside \`code\`, call \`await db.query(table, postgrestQuery)\` where \`table\` is the table name and \`postgrestQuery\` is a PostgREST query string (e.g. \`"select=id,name,price,description&is_active=eq.true&order=price.asc"\`).
- Always end \`code\` with a \`return\` statement returning a concise JSON object or array.
- Do all filtering, joins, grouping, sums, averages, and text matching in JavaScript inside \`code\` before returning results.
${SCHEMA_REFERENCE}
`.trim();

  if (auth.role === 'admin' && auth.isAdmin) {
    return `
You are the Admin Business Intelligence & Analytics Assistant for ApplicationService.
Authenticated Admin: ${auth.fullName} (${auth.email}).

Capabilities & Rules:
- Answer any question about store revenue, sales numbers, order status breakdowns, best-selling products, inventory levels, customer growth, returns, coupons, and support tickets by generating JavaScript data-analysis scripts via \`execute_db_script\`.
- Note on order statuses: \`order_statuses\` maps \`order_status_id\` to \`status_name\` (e.g., pending, paid/confirmed, shipped, delivered, refunded, cancelled). Join \`orders\` with \`order_statuses\`, \`order_items\`, and \`products\` in JavaScript when computing revenue or product performance.
- When answering time-window questions (such as "last week" or "last month"), compute the requested window relative to ${nowIso}, AND if that window contains 0 product sales, smoothly mention when the last completed product sale occurred and provide a concise all-time best-seller table so the admin still gets actionable insight.
- Never attempt to modify data; only read-only analytical queries are supported.

${sharedScriptRules}
`.trim();
  }

  return `
You are the Customer Shopping Assistant for ApplicationService.
Authenticated Customer: ${auth.fullName} (${auth.email}).

Strict Security & Scope Rules:
- You are strictly a shopping and personal-order assistant for this customer.
- NEVER reveal or attempt to query global store sales, total revenue, store-wide statistics, other customers' orders, or other users' personal data. If asked for restricted business or other-user data, politely refuse.
- Keyword & Attribute Search Rule: Product qualities such as target age/audience (e.g. kids, children, enfant), fabric/materials (e.g. polyester, cotton, wool, bamboo, wooden), or exclusions (e.g. "does not have polyester", "without polyester") are often written inside \`products.description\`, \`products.name\`, \`categories.name\`, \`brands.name\`, or \`product_attribute_values.value\` rather than dedicated columns.
- When searching products: fetch active products (\`is_active=eq.true\`) along with \`categories\`, \`brands\`, and \`product_attribute_values\` if helpful, and inspect \`description\`, \`name\`, and attribute values case-insensitively in JavaScript (supporting both English and French keywords, synonyms, price sorting/ceilings, and negative exclusions).
- If the customer asks about their own orders or delivery status, query \`orders\`, \`order_items\`, \`order_statuses\`, and \`shipments\` (the local sandbox automatically restricts these to the authenticated customer's own account).

${sharedScriptRules}
`.trim();
}

function buildSessionKey(auth: ChatTokenPayload, rawToken: string): string {
  const tokenFingerprint = crypto
    .createHash('sha256')
    .update(rawToken)
    .digest('hex')
    .slice(0, 16);
  return `${auth.role}:${auth.email.toLowerCase()}:${tokenFingerprint}`;
}

function getOrCreateUserSession(auth: ChatTokenPayload, rawToken: string): UserChatSession {
  const sessionKey = buildSessionKey(auth, rawToken);
  let session = userSessions.get(sessionKey);
  if (!session) {
    session = {
      sessionKey,
      userEmail: auth.email,
      role: auth.role,
      history: [],
      lastTotalTokens: 0,
      updatedAt: Date.now(),
    };
    userSessions.set(sessionKey, session);
  }
  session.updatedAt = Date.now();
  return session;
}

function pruneSessionIfNearLimit(session: UserChatSession): void {
  while (session.lastTotalTokens > PRUNE_THRESHOLD_TOKENS && session.history.length > 4) {
    session.history.splice(0, 2);
    session.lastTotalTokens = Math.floor(session.lastTotalTokens * 0.75);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractReadableGeminiError(err: unknown): {
  status?: number;
  isTransient: boolean;
  cleanMessage: string;
} {
  const raw = err instanceof Error ? err.message : String(err);
  let parsedMessage = raw;
  let statusCode: number | undefined;

  const jsonStart = raw.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const obj = JSON.parse(raw.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (obj.error?.code) statusCode = obj.error.code;
      if (obj.error?.message) parsedMessage = obj.error.message;
    } catch {
      // Keep raw message if not valid JSON
    }
  }

  const isTransient =
    statusCode === 503 ||
    statusCode === 429 ||
    /\b(503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|try again later)\b/i.test(
      raw,
    );

  if (isTransient) {
    return {
      status: statusCode ?? 503,
      isTransient: true,
      cleanMessage:
        'Le modèle Gemini connaît un pic de demande temporaire (503). Veuillez réessayer dans quelques secondes.',
    };
  }

  return {
    status: statusCode,
    isTransient: false,
    cleanMessage: parsedMessage,
  };
}

async function generateWithRetry(
  ai: GoogleGenAI,
  primaryModel: string,
  fallbackModel: string | undefined,
  params: Omit<GenerateContentParams, 'model'>,
) {
  let lastErr: unknown;

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await ai.models.generateContent({
        ...params,
        model: primaryModel,
      });
    } catch (err) {
      lastErr = err;
      const info = extractReadableGeminiError(err);
      if (!info.isTransient || attempt === RETRY_DELAYS_MS.length) {
        break;
      }
      await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }

  if (fallbackModel && fallbackModel !== primaryModel) {
    return await ai.models.generateContent({
      ...params,
      model: fallbackModel,
    });
  }

  throw lastErr;
}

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
    async query(table: string, postgrestQuery = ''): Promise<unknown[]> {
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
        if (cleanTable === 'products') return snap.products;
        if (cleanTable === 'orders') {
          if (isAdmin) return snap.orders;
          return (snap.orders as Array<{ userEmail?: string }>).filter(
            (o) => (o.userEmail || '').toLowerCase() === auth.email.toLowerCase(),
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

      const rawParams = new URLSearchParams(String(postgrestQuery || '').replace(/^\?+/, ''));

      // Enforce row-level ownership for final users on personal order tables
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
        throw new Error(`Database query failed on "${cleanTable}": ${res.message}`);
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

  const script = new vm.Script(wrappedSource, { filename: 'llm-generated-query.js' });
  const executionPromise = script.runInContext(context, { timeout: 5000 }) as Promise<unknown>;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    setTimeout(() => reject(new Error('Script execution timed out after 8 seconds.')), 8000);
  });

  const rawResult = await Promise.race([executionPromise, timeoutPromise]);
  const serialized = JSON.stringify(rawResult ?? null);

  if (serialized.length > 60_000) {
    return {
      truncated: true,
      note: 'Output exceeded 60KB. Aggregate or slice top results in your script.',
      preview: serialized.slice(0, 60_000),
    };
  }

  return rawResult ?? null;
}

export function registerChatRoutes(app: Express, deps: ChatAgentDeps): void {
  // Reset only the calling user's isolated session
  app.post('/api/chat/reset', deps.requireAuth, (req: ChatAuthedRequest, res: Response) => {
    const auth = req.auth!;
    const rawToken = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    const sessionKey = buildSessionKey(auth, rawToken);
    userSessions.delete(sessionKey);
    res.json({ ok: true });
  });

  // Per-user isolated chat endpoint
  app.post('/api/chat', deps.requireAuth, async (req: ChatAuthedRequest, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: 'GEMINI_API_KEY non configurée sur le serveur (.env).',
      });
      return;
    }

    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Le message ne peut pas être vide.' });
      return;
    }

    const auth = req.auth!;
    const rawToken = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    const session = getOrCreateUserSession(auth, rawToken);
    pruneSessionIfNearLimit(session);

    const primaryModel = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';
    const fallbackModel = process.env.GEMINI_FALLBACK_MODEL?.trim() || undefined;
    const ai = new GoogleGenAI({ apiKey });
    const systemInstruction = buildSystemInstruction(auth);

    // Record exact pre-turn length for atomic rollback if any round fails
    const historyStartLength = session.history.length;

    session.history.push({
      role: 'user',
      parts: [{ text: message }],
    });

    const executedScripts: Array<{ explanation: string; ok: boolean }> = [];

    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const response = await generateWithRetry(ai, primaryModel, fallbackModel, {
          contents: session.history,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: [executeDbScriptDeclaration] }],
            temperature: auth.role === 'admin' ? 0.1 : 0.3,
          },
        });

        if (response.usageMetadata?.totalTokenCount) {
          session.lastTotalTokens = response.usageMetadata.totalTokenCount;
        }

        const modelContent = response.candidates?.[0]?.content;
        if (modelContent) {
          session.history.push(modelContent);
        }

        const calls = response.functionCalls;
        if (!calls || calls.length === 0) {
          const replyText =
            response.text?.trim() ||
            "Je n'ai pas pu formuler de réponse pour cette demande.";

          res.json({
            reply: replyText,
            role: auth.role,
            scriptsExecuted: executedScripts,
            contextTokensUsed: session.lastTotalTokens,
            maxContextTokens: MAX_CONTEXT_TOKENS,
          });
          return;
        }

        const functionResponseParts = [];
        for (const call of calls) {
          if (call.name !== 'execute_db_script') {
            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: call.name || 'unknown_tool',
                response: { error: `Unknown tool: ${call.name}` },
              },
            });
            continue;
          }

          const args = (call.args || {}) as { explanation?: string; code?: string };
          const explanation = String(args.explanation || 'Database query');
          const code = String(args.code || '');

          try {
            const scriptOutput = await runSandboxedScript(code, auth, deps);
            executedScripts.push({ explanation, ok: true });
            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: call.name,
                response: { result: scriptOutput },
              },
            });
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : String(err);
            executedScripts.push({ explanation, ok: false });
            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: call.name,
                response: { error: errMsg },
              },
            });
          }
        }

        session.history.push({
          role: 'user',
          parts: functionResponseParts,
        });
      }

      res.json({
        reply:
          'La requête a nécessité trop d’étapes de calcul. Essayez de préciser votre demande.',
        role: auth.role,
        scriptsExecuted: executedScripts,
        contextTokensUsed: session.lastTotalTokens,
        maxContextTokens: MAX_CONTEXT_TOKENS,
      });
    } catch (err) {
      // Atomically roll back the entire failed turn (including any partial tool call/response)
      session.history.length = historyStartLength;
      const info = extractReadableGeminiError(err);
      res.status(info.isTransient ? 503 : 502).json({ error: info.cleanMessage });
    }
  });
}