import { useNavigate } from 'react-router-dom';
import { ServiceTopBar } from '../components/ServiceTopBar';
import { ProductImage } from '../components/ProductImage';
import { useAuth } from '../context/AuthContext';
import { useProducts } from '../context/ProductContext';

export function AllProductsScreen() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { products, isLoading } = useProducts();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-white">
      <ServiceTopBar canNavigateBack={false} onLogoutClick={handleLogout} />

      <main className="mx-auto max-w-3xl p-4">
        {products.length === 0 && isLoading ? (
          <div className="flex min-h-[60vh] items-center justify-center">
            <div
              className="h-10 w-10 animate-spin rounded-full border-4 border-neutral-200 border-t-[#C2272C]"
              role="status"
              aria-label="Chargement des produits"
            />
          </div>
        ) : (
          <div className="flex flex-col gap-3 pb-4">
            {products.map((product) => (
              <button
                key={product.id}
                type="button"
                onClick={() => navigate(`/product/${product.id}`)}
                className="flex min-h-[126px] w-full cursor-pointer items-center gap-4 rounded-xl border border-neutral-200 bg-neutral-50 p-2.5 text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2272C]"
              >
                <ProductImage
                  src={product.imageUrl}
                  alt={product.name}
                  className="h-[100px] w-[100px] shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-bold text-black">{product.name}</h2>
                  <p className="mt-1 text-base font-semibold tabular-nums text-[#15803D]">
                    {product.price} $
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
