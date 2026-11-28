import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { DbStatus, Product } from '../types/models';
import { fetchDbStatus, fetchProducts } from '../services/api';

interface ProductContextValue {
  products: Product[];
  isLoading: boolean;
  error: string | null;
  dbStatus: DbStatus | null;
  refreshProducts: () => Promise<void>;
  getProductById: (id: number) => Product | undefined;
}

const ProductContext = createContext<ProductContextValue | undefined>(undefined);

export function ProductProvider({ children }: { children: ReactNode }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [dbStatus, setDbStatus] = useState<DbStatus | null>(null);

  const refreshProducts = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [productsResult, statusResult] = await Promise.all([
        fetchProducts(),
        fetchDbStatus().catch(() => null),
      ]);
      setProducts(productsResult.products);
      if (statusResult) {
        setDbStatus(statusResult);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les produits Supabase');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProducts();
  }, [refreshProducts]);

  const getProductById = useCallback(
    (id: number) => products.find((p) => p.id === id),
    [products],
  );

  return (
    <ProductContext.Provider
      value={{ products, isLoading, error, dbStatus, refreshProducts, getProductById }}
    >
      {children}
    </ProductContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useProducts(): ProductContextValue {
  const ctx = useContext(ProductContext);
  if (!ctx) {
    throw new Error('useProducts must be used within a ProductProvider');
  }
  return ctx;
}
