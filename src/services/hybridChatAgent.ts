import {
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
  type GenerativeModel,
} from 'firebase/ai';
import { getFirebaseAiClient } from '../lib/firebase';
import type { AuthUser } from '../types/models';
import { executeDbScript } from './api';

export type InferenceOrigin = 'ON_DEVICE' | 'IN_CLOUD';

export interface HybridChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface HybridChatResult {
  reply: string;
  inferenceSource: InferenceOrigin;
  scriptsExecuted: Array<{ explanation: string; ok: boolean }>;
}

interface IsolatedClientSession {
  key: string;
  turns: HybridChatTurn[];
  updatedAt: number;
}

const MAX_HISTORY_TURNS = 10;
const PRIMARY_CLOUD_MODEL = 'gemini-3.8-flash';

const isolatedSessions = new Map<string, IsolatedClientSession>();

const ADMIN_SCHEMA = `
Tables & Columns:
- products(id, name, description, price, sku, is_active, brand_id, category_id, created_at)
- categories(id, name, parent_category_id) | brands(id, name)
- product_attributes(id, name) | product_attribute_values(id, product_id, attribute_id, value)
- product_reviews(id, product_id, user_id, rating, title, comment, created_at)
- product_inventories(id, product_id, warehouse_id, quantity_on_hand, quantity_reserved, reorder_level)
- orders(id, user_id, order_status_id, total, subtotal, tax_amount, shipping_cost, discount_amount, coupon_id, created_at)
- order_items(id, order_id, product_id, quantity, unit_price, discount_amount, tax_amount)
- order_statuses(id, status_name, description)
- payments(id, order_id, payment_method_id, amount, status, processed_at) | payment_methods(id, name)
- shipments(id, order_id, shipping_method_id, shipped_at, delivered_at, tracking_number)
- users(id, email, first_name, last_name, phone, is_admin, created_at) | addresses(id, user_id, city, country_id)
- discount_coupons(id, code, discount_type, discount_value, min_purchase_amount, is_active, starts_at, ends_at)
- order_returns(id, order_item_id, reason_id, quantity, status, requested_at) | return_reasons(id, reason_text)
- support_tickets(id, user_id, subject, priority, status, created_at) | support_messages(id, ticket_id, sender_type, message, sent_at)
`.trim();

const CUSTOMER_SCHEMA = `
Tables & Columns:
- products(id, name, description, price, sku, is_active, brand_id, category_id, created_at)
- categories(id, name) | brands(id, name)
- product_attributes(id, name) | product_attribute_values(id, product_id, attribute_id, value)
- product_reviews(id, product_id, rating, title, comment, created_at)
- product_inventories(id, product_id, quantity_on_hand)
- orders(id, created_at, order_status_id, total, subtotal, shipping_cost, discount_amount)
- order_items(id, order_id, product_id, quantity, unit_price)
- order_statuses(id, status_name, description)
- shipments(id, order_id, shipped_at, delivered_at, tracking_number)
`.trim();

function getSessionKey(user: AuthUser, token: string): string {
  return `${user.role}:${user.email.toLowerCase()}:${token.slice(-16)}`;
}

function getOrCreateSession(user: AuthUser, token: string): IsolatedClientSession {
  const key = getSessionKey(user, token);
  let session = isolatedSessions.get(key);
  if (!session) {
    session = { key, turns: [], updatedAt: Date.now() };
    isolatedSessions.set(key, session);
  }
  session.updatedAt = Date.now();
  return session;
}

export function clearIsolatedClientSession(user: AuthUser | null, token: string | null): void {
  if (!user || !token) return;
  isolatedSessions.delete(getSessionKey(user, token));
}

function detectLanguageCode(text: string): 'fr' | 'en' {
  const frenchMarkers =
    /\b(bonjour|salut|merci|quels?|quelles?|combien|produits?|commandes?|ventes?|sans|avec|pour|enfants?|prix|total|chiffre|affaires?|meilleur|moins|cher|semaine|mois|année)\b/i;
  return frenchMarkers.test(text) ? 'fr' : 'en';
}

function extractJsCodeBlock(rawText: string): string | null {
  const match = rawText.match(/```(?:js|javascript)?\s*([\s\S]*?)```/i);
  if (!match) return null;
  const code = match[1].trim();
  return code.length > 0 ? code : null;
}

function buildPlannerPrompt(
  user: AuthUser,
  history: HybridChatTurn[],
  userMessage: string,
  previousError?: string,
): string {
  const isAdmin = user.role === 'admin' && Boolean(user.isAdmin);
  const nowIso = new Date().toISOString();

  const recent = history
    .slice(-4)
    .map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text.slice(0, 220)}`)
    .join('\n');

  const queryOptimizationRules = `
How to query the database:
- If the message needs database data, reply ONLY with a single \`\`\`js ... \`\`\` code block (no extra text).
- If the message does NOT need database data (e.g., greeting, identity question, or out-of-scope refusal), reply directly in natural language.
- IMPORTANT: ONLY \`await db.query(table, postgrestQuery)\` exists on \`db\` (no other helper methods exist). Always end with \`return <result>;\`.
- OPTIMIZE your PostgREST query string so PostgreSQL filters, projects columns, orders, and limits rows server-side:
  - Example: \`return await db.query('products', 'select=id,name,price,description&is_active=eq.true&order=price.asc&limit=5');\`
  - Filters: \`is_active=eq.true\`, \`price=lte.50\`, \`created_at=gte.2026-01-01\`
  - When joining multiple tables or doing case-insensitive keyword/exclusion filtering on \`description\`, fetch only needed columns via \`Promise.all([...])\` and aggregate/slice in JS before returning.`.trim();

  if (isAdmin) {
    return `You are the Admin Analytics & Store Assistant. Current UTC date: ${nowIso}.
${queryOptimizationRules}
- For revenue or best-seller questions, join \`orders\` with \`order_statuses\` (\`status_name\`) and exclude \`cancelled\`/\`refunded\` statuses unless asked. If a recent time window has 0 sales, also include all-time totals and the latest order date in your returned object.

${ADMIN_SCHEMA}
${recent ? `\nRecent conversation:\n${recent}` : ''}${previousError ? `\nYour previous script failed with: ${previousError}\nWrite a fixed \`\`\`js\`\`\` block.` : ''}
Admin request: ${userMessage}`;
  }

  return `You are the Customer Shopping Assistant for ${user.fullName}.
${queryOptimizationRules}
- SECURITY: Never query store-wide revenue, total sales, best-selling store metrics, or other customers' data—refuse politely in plain text.
- For product searches (materials, kids/audience, exclusions like "without polyester"), filter active products (\`is_active=eq.true\`) across \`name\`, \`description\`, and \`product_attribute_values\` in JS.
- For personal orders, query \`orders\`, \`order_items\`, \`order_statuses\`, \`shipments\` (auto-restricted to this customer).

${CUSTOMER_SCHEMA}
${recent ? `\nRecent conversation:\n${recent}` : ''}${previousError ? `\nYour previous script failed with: ${previousError}\nWrite a fixed \`\`\`js\`\`\` block.` : ''}
Customer request: ${userMessage}`;
}

function buildSynthesisPrompt(
  user: AuthUser,
  userMessage: string,
  scriptResult: unknown,
): string {
  const isAdmin = user.role === 'admin' && Boolean(user.isAdmin);
  return `You are the ${isAdmin ? 'Admin Analytics' : 'Shopping'} Assistant for ApplicationService.
Answer clearly and naturally (like ChatGPT/Gemini) in the same language as the user's question.
- Start directly with a concise 1-2 sentence takeaway.
- Format dates cleanly (never raw ISO timestamps or internal table names).
- Use concise bullet points or a compact Markdown table (max 3-4 columns) when listing multiple items.

Question: ${userMessage}
Query result: ${JSON.stringify(scriptResult)}`;
}

function parseRetrySeconds(raw: string): number | null {
  const match = raw.match(/retry in\s+([\d.]+)s/i) || raw.match(/"retryDelay":"([\d.]+)s"/i);
  if (!match) return null;
  const secs = Math.ceil(Number(match[1]));
  return Number.isFinite(secs) && secs > 0 ? secs : null;
}

function extractCleanErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/\b(429|RESOURCE_EXHAUSTED|quota|rate-limit)\b/i.test(raw)) {
    const secs = parseRetrySeconds(raw);
    if (secs !== null && secs > 120) {
      const hrs = Math.floor(secs / 3600);
      const mins = Math.ceil((secs % 3600) / 60);
      return `Quota journalier Free Tier atteint sur l'API Cloud Gemini. Réessayez dans ~${hrs}h ${mins}min.`;
    }
    const waitHint = secs ? ` Réessayez dans ${secs}s.` : ' Réessayez dans 1 minute.';
    return `Limite de requêtes atteinte sur l'API Cloud Gemini.${waitHint}`;
  }
  if (/\b(503|UNAVAILABLE|high demand|overloaded)\b/i.test(raw)) {
    return 'Le service Cloud Gemini est temporairement surchargé (503). Veuillez réessayer dans quelques secondes.';
  }
  return raw;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithSmartRetry(model: GenerativeModel, prompt: string) {
  try {
    return await model.generateContent(prompt);
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    if (/\b(429|RESOURCE_EXHAUSTED|quota)\b/i.test(raw)) {
      const secs = parseRetrySeconds(raw);
      if (secs !== null && secs <= 15) {
        await sleep((secs + 1) * 1000);
        return await model.generateContent(prompt);
      }
    }
    throw err;
  }
}

function createTextModel(
  useOnDeviceHybrid: boolean,
  lang: 'fr' | 'en',
  cloudModelName: string,
  temperature: number,
): GenerativeModel {
  const ai = getFirebaseAiClient();

  if (useOnDeviceHybrid) {
    return getGenerativeModel(ai, {
      mode: InferenceMode.PREFER_ON_DEVICE,
      onDeviceParams: {
        createOptions: {
          expectedOutputs: [{ type: 'text', languages: [lang] }],
        } as Record<string, unknown>,
      },
      inCloudParams: {
        model: cloudModelName,
        generationConfig: { temperature },
      },
    });
  }

  return getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: cloudModelName,
      generationConfig: { temperature },
    },
  });
}

export async function runHybridChatTurn(
  message: string,
  user: AuthUser,
  token: string,
): Promise<HybridChatResult> {
  const isAdmin = user.role === 'admin' && Boolean(user.isAdmin);
  const useOnDeviceHybrid = isAdmin;
  const lang = detectLanguageCode(message);
  const cloudModel =
    (import.meta.env.VITE_FIREBASE_CLOUD_MODEL || '').trim() || PRIMARY_CLOUD_MODEL;

  const session = getOrCreateSession(user, token);
  const plannerPrompt = buildPlannerPrompt(user, session.turns, message);

  let usedOnDevice = false;
  let plannerOutput = '';

  try {
    const planRes = await generateWithSmartRetry(
      createTextModel(useOnDeviceHybrid, lang, cloudModel, 0.1),
      plannerPrompt,
    );
    usedOnDevice = planRes.response.inferenceSource === InferenceSource.ON_DEVICE;
    plannerOutput = planRes.response.text().trim();
  } catch (err) {
    if (!useOnDeviceHybrid) {
      throw new Error(extractCleanErrorMessage(err));
    }
    try {
      const fallbackRes = await generateWithSmartRetry(
        createTextModel(false, lang, cloudModel, 0.1),
        plannerPrompt,
      );
      plannerOutput = fallbackRes.response.text().trim();
      usedOnDevice = false;
    } catch (cloudErr) {
      throw new Error(extractCleanErrorMessage(cloudErr));
    }
  }

  const scriptsExecuted: Array<{ explanation: string; ok: boolean }> = [];
  let generatedCode = extractJsCodeBlock(plannerOutput);
  let finalReply = generatedCode ? '' : plannerOutput;

  if (generatedCode) {
    let scriptResult: unknown;

    try {
      const execRes = await executeDbScript(generatedCode, 'Optimized database query', token);
      scriptResult = execRes.result;
      scriptsExecuted.push({ explanation: 'Optimized query', ok: true });
    } catch (scriptErr) {
      const errMsg = scriptErr instanceof Error ? scriptErr.message : String(scriptErr);
      const repairPrompt = buildPlannerPrompt(user, session.turns, message, errMsg);

      try {
        const repairRes = await generateWithSmartRetry(
          createTextModel(usedOnDevice, lang, cloudModel, 0.1),
          repairPrompt,
        );
        if (usedOnDevice) {
          usedOnDevice = repairRes.response.inferenceSource === InferenceSource.ON_DEVICE;
        }
        const repairedText = repairRes.response.text().trim();
        generatedCode = extractJsCodeBlock(repairedText);

        if (generatedCode) {
          const retryExec = await executeDbScript(generatedCode, 'Optimized database query', token);
          scriptResult = retryExec.result;
          scriptsExecuted.push({ explanation: 'Optimized query', ok: true });
        } else {
          finalReply = repairedText;
        }
      } catch (repairErr) {
        if (!usedOnDevice) {
          throw new Error(extractCleanErrorMessage(repairErr));
        }
        try {
          const cloudRes = await generateWithSmartRetry(
            createTextModel(false, lang, cloudModel, 0.1),
            plannerPrompt,
          );
          const cloudText = cloudRes.response.text().trim();
          const cloudCode = extractJsCodeBlock(cloudText);
          usedOnDevice = false;

          if (cloudCode) {
            const cloudExec = await executeDbScript(cloudCode, 'Optimized database query', token);
            scriptResult = cloudExec.result;
            scriptsExecuted.push({ explanation: 'Optimized query', ok: true });
          } else {
            finalReply = cloudText;
          }
        } catch (cloudErr) {
          throw new Error(extractCleanErrorMessage(cloudErr));
        }
      }
    }

    if (!finalReply) {
      const synthesisPrompt = buildSynthesisPrompt(user, message, scriptResult);

      try {
        const synthRes = await generateWithSmartRetry(
          createTextModel(usedOnDevice, lang, cloudModel, 0.25),
          synthesisPrompt,
        );
        if (usedOnDevice) {
          usedOnDevice = synthRes.response.inferenceSource === InferenceSource.ON_DEVICE;
        }
        finalReply = synthRes.response.text().trim();
      } catch (synthErr) {
        if (!useOnDeviceHybrid) {
          throw new Error(extractCleanErrorMessage(synthErr));
        }
        try {
          const cloudSynthRes = await generateWithSmartRetry(
            createTextModel(false, lang, cloudModel, 0.25),
            synthesisPrompt,
          );
          finalReply = cloudSynthRes.response.text().trim();
          usedOnDevice = false;
        } catch (cloudSynthErr) {
          throw new Error(extractCleanErrorMessage(cloudSynthErr));
        }
      }
    }
  }

  if (!finalReply) {
    finalReply = "Je n'ai pas pu générer de réponse pour cette demande.";
  }

  session.turns.push({ role: 'user', text: message });
  session.turns.push({ role: 'assistant', text: finalReply });
  if (session.turns.length > MAX_HISTORY_TURNS) {
    session.turns.splice(0, session.turns.length - MAX_HISTORY_TURNS);
  }

  return {
    reply: finalReply,
    inferenceSource: usedOnDevice ? 'ON_DEVICE' : 'IN_CLOUD',
    scriptsExecuted,
  };
}