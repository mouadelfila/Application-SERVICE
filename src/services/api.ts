import type {
  AdminConfigStatus,
  AuthUser,
  DbStatus,
  Order,
  OrderStatus,
  Product,
  UserSummary,
} from '../types/models';

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Erreur HTTP ${res.status}`);
  }
  return data;
}

export function fetchDbStatus(): Promise<DbStatus> {
  return apiRequest<DbStatus>('/api/db-status');
}

export function fetchAdminStatus(): Promise<AdminConfigStatus> {
  return apiRequest<AdminConfigStatus>('/api/admin/status');
}

export function setupAdminPasscode(
  password: string,
): Promise<{ token: string; user: AuthUser }> {
  return apiRequest<{ token: string; user: AuthUser }>('/api/admin/setup', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export function loginAdmin(
  password: string,
): Promise<{ token: string; user: AuthUser }> {
  return apiRequest<{ token: string; user: AuthUser }>('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export function loginWithCredentials(
  email: string,
  password: string,
): Promise<{ token: string; user: AuthUser }> {
  return apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function registerWithCredentials(payload: {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{ token: string; user: AuthUser }> {
  return apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchProducts(): Promise<{ products: Product[]; source: string }> {
  return apiRequest<{ products: Product[]; source: string }>('/api/products');
}

export function createProduct(
  payload: Omit<Product, 'id'>,
  token: string,
): Promise<{ product: Product }> {
  return apiRequest<{ product: Product }>(
    '/api/products',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  );
}

export function updateProduct(
  id: number,
  payload: Partial<Omit<Product, 'id'>>,
  token: string,
): Promise<{ product: Product }> {
  return apiRequest<{ product: Product }>(
    `/api/products/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  );
}

export function deleteProduct(id: number, token: string): Promise<{ deletedId: number }> {
  return apiRequest<{ deletedId: number }>(
    `/api/products/${id}`,
    {
      method: 'DELETE',
    },
    token,
  );
}

export function submitOrder(
  payload: {
    productId: number;
    quantity: number;
    customerName: string;
    address: string;
    phone: string;
  },
  token: string,
): Promise<{ order: Order }> {
  return apiRequest<{ order: Order }>(
    '/api/orders',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  );
}

export function fetchOrders(token: string): Promise<{ orders: Order[]; source: string }> {
  return apiRequest<{ orders: Order[]; source: string }>('/api/orders', {}, token);
}

export function updateOrderStatus(
  id: number,
  status: OrderStatus,
  token: string,
): Promise<{ order: Order }> {
  return apiRequest<{ order: Order }>(
    `/api/orders/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
    token,
  );
}

export function fetchUsers(
  token: string,
): Promise<{ users: UserSummary[]; hasIsAdminColumn?: boolean }> {
  return apiRequest<{ users: UserSummary[]; hasIsAdminColumn?: boolean }>(
    '/api/users',
    {},
    token,
  );
}

export function updateUserAdminRole(
  id: number,
  isAdmin: boolean,
  token: string,
): Promise<{ id: number; isAdmin: boolean }> {
  return apiRequest<{ id: number; isAdmin: boolean }>(
    `/api/users/${id}/admin`,
    {
      method: 'PATCH',
      body: JSON.stringify({ isAdmin }),
    },
    token,
  );
}

export interface ChatApiResponse {
  reply: string;
  role: 'user' | 'admin';
  scriptsExecuted: Array<{ explanation: string; ok: boolean }>;
  contextTokensUsed: number;
  maxContextTokens: number;
}

export function sendChatMessage(
  message: string,
  token: string,
): Promise<ChatApiResponse> {
  return apiRequest<ChatApiResponse>(
    '/api/chat',
    {
      method: 'POST',
      body: JSON.stringify({ message }),
    },
    token,
  );
}

export function resetChatSession(token: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(
    '/api/chat/reset',
    { method: 'POST' },
    token,
  );
}