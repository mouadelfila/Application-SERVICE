import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Product } from '../types/models';
import { fetchAndCacheProducts, getCachedProducts } from '../services/productApi';

interface ProductContextValue {
  products: Product[];
  isLoading: boolean;
  refreshProducts: () => Promise<void>;
  getProductById: (id: number) => Product | undefined;
}

const ProductContext = createContext<ProductContextValue | undefined>(undefined);

export function ProductProvider({ children }: { children: ReactNode }) {
  const [products, setProducts] = useState<Product[]>(() => getCachedProducts());
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshProducts = useCallback(async () => {
    setIsLoading(true);
    try {
      const fetched = await fetchAndCacheProducts();
      setProducts(fetched);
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
    <ProductContext.Provider value={{ products, isLoading, refreshProducts, getProductById }}>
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
