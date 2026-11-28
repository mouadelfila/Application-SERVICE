export interface Product {
  id: number;
  name: string;
  price: number;
  description: string;
  imageUrl: string;
  sku?: string;
  compareAtPrice?: number | null;
}

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Shipped'
  | 'Delivered'
  | 'Refunded'
  | 'Cancelled';

export interface Order {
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

export interface AuthUser {
  id?: number;
  email: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  phone?: string;
  isAdmin: boolean;
  role: 'user' | 'admin';
}

export interface UserSummary {
  id?: number;
  email: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  phone?: string;
  isAdmin: boolean;
  role: 'user' | 'admin';
  createdAt: string;
}

export interface DbStatus {
  mode: 'supabase' | 'sample-fallback';
  supabaseUrl: string;
  connected: boolean;
  schemaReachable?: boolean;
  tableCount?: number;
  hasIsAdminColumn?: boolean;
  hint?: string;
  reason: string;
}

export interface AdminConfigStatus {
  configured: boolean;
  hasIsAdminColumn: boolean;
  source: 'db' | 'env' | 'claimed' | 'unclaimed';
}
