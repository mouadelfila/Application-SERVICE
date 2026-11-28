import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { ServiceTopBar } from '../components/ServiceTopBar';
import { ProductImage } from '../components/ProductImage';
import { useAuth } from '../context/AuthContext';
import { useProducts } from '../context/ProductContext';

export function AllProductsScreen() {
  const [searchQuery, setSearchQuery] = useState('');
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { products, isLoading, error, refreshProducts } = useProducts();

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q),
    );
  }, [products, searchQuery]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-neutral-50">
      <ServiceTopBar canNavigateBack={false} onLogoutClick={handleLogout} />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-black">Catalogue Produits</h1>
            <p className="mt-0.5 text-sm text-neutral-600 tabular-nums">
              {filteredProducts.length} article{filteredProducts.length > 1 ? 's' : ''} disponible
              {filteredProducts.length > 1 ? 's' : ''}
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un produit..."
              aria-label="Rechercher un produit"
              className="h-11 w-full rounded-lg border border-neutral-300 bg-white pr-3.5 pl-9 text-sm text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
            />
          </div>
        </div>

        {error && products.length === 0 ? (
          <div className="flex min-h-[40vh] flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 p-8 text-center">
            <p className="text-base font-medium text-red-700">{error}</p>
            <button
              type="button"
              onClick={() => void refreshProducts()}
              className="mt-4 cursor-pointer rounded-lg bg-[#C2272C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#a62024]"
            >
              Réessayer
            </button>
          </div>
        ) : products.length === 0 && isLoading ? (
          <div className="flex min-h-[55vh] items-center justify-center">
            <div
              className="h-10 w-10 animate-spin rounded-full border-4 border-neutral-200 border-t-[#C2272C]"
              role="status"
              aria-label="Chargement des produits"
            />
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="flex min-h-[40vh] flex-col items-center justify-center rounded-xl border border-neutral-200 bg-white p-8 text-center">
            <p className="text-base font-medium text-neutral-700">
              Aucun produit ne correspond à votre recherche.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-4 cursor-pointer rounded-lg bg-[#C2272C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#a62024]"
            >
              Réinitialiser le filtre
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProducts.map((product) => (
              <button
                key={product.id}
                type="button"
                onClick={() => navigate(`/product/${product.id}`)}
                className="group flex flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2272C] cursor-pointer"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-neutral-100">
                  <ProductImage
                    src={product.imageUrl}
                    alt={product.name}
                    productId={product.id}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h2 className="line-clamp-1 text-base font-bold text-black">
                      {product.name}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-sm text-neutral-600">
                      {product.description}
                    </p>
                  </div>
                  <p className="mt-3 text-lg font-bold tabular-nums text-[#15803D]">
                    {product.price.toFixed(2)} $
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
