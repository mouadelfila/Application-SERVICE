import type { Product, ProductResponse } from '../types/models';

const PRODUCTS_STORAGE_KEY = 'app_service_products_v1';
const DUMMY_JSON_URL = 'https://dummyjson.com/products';

const FALLBACK_PRODUCTS: Product[] = [
  {
    id: 1,
    name: 'laptop 13 inch',
    price: 899.99,
    description: 'Compact 13-inch laptop built for daily productivity and portable performance.',
    imageUrl: '/assets/image_1.jpg',
  },
  {
    id: 2,
    name: 'laptop 14 inch',
    price: 1099.99,
    description: 'Balanced 14-inch workstation laptop with crisp display and all-day battery life.',
    imageUrl: '/assets/image_2.jpg',
  },
  {
    id: 3,
    name: 'laptop 13 in',
    price: 949.99,
    description: 'Lightweight 13-inch notebook engineered for seamless multitasking.',
    imageUrl: '/assets/image_3.jpg',
  },
  {
    id: 4,
    name: 'Camera',
    price: 549.0,
    description: 'High-resolution digital camera with fast autofocus for crisp stills and video.',
    imageUrl: '/assets/image_4.jpg',
  },
  {
    id: 5,
    name: 'Pink Headphones',
    price: 129.99,
    description: 'Wireless over-ear headphones in pink finish with clear acoustic isolation.',
    imageUrl: '/assets/image_5.jpg',
  },
  {
    id: 6,
    name: 'Black Headphones',
    price: 139.99,
    description: 'Matte black studio headphones delivering balanced sound and cushioned comfort.',
    imageUrl: '/assets/image_6.jpg',
  },
];

function sortByPriceAsc(products: Product[]): Product[] {
  return [...products].sort((a, b) => a.price - b.price);
}

export function getCachedProducts(): Product[] {
  try {
    const raw = localStorage.getItem(PRODUCTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Product[];
    if (!Array.isArray(parsed)) return [];
    return sortByPriceAsc(parsed);
  } catch {
    return [];
  }
}

function saveProductsToCache(products: Product[]): void {
  try {
    localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(products));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchAndCacheProducts(): Promise<Product[]> {
  try {
    const response = await fetch(DUMMY_JSON_URL);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as ProductResponse;
    if (Array.isArray(data.products) && data.products.length > 0) {
      const mapped: Product[] = data.products.map((item) => ({
        id: item.id,
        name: item.title,
        price: item.price,
        description: item.description,
        imageUrl: item.thumbnail,
      }));
      const sorted = sortByPriceAsc(mapped);
      saveProductsToCache(sorted);
      return sorted;
    }
  } catch {
    // Fall back to cached or bundled local assets if offline/blocked
  }

  const cached = getCachedProducts();
  if (cached.length > 0) {
    return cached;
  }

  const fallbackSorted = sortByPriceAsc(FALLBACK_PRODUCTS);
  saveProductsToCache(fallbackSorted);
  return fallbackSorted;
}
