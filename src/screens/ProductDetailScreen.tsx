import { useNavigate, useParams } from 'react-router-dom';
import { ServiceTopBar } from '../components/ServiceTopBar';
import { ProductImage } from '../components/ProductImage';
import { useAuth } from '../context/AuthContext';
import { useProducts } from '../context/ProductContext';

export function ProductDetailScreen() {
  const { productId } = useParams<{ productId: string }>();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { getProductById, isLoading } = useProducts();

  const numericId = Number(productId);
  const product = Number.isFinite(numericId) ? getProductById(numericId) : undefined;

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-neutral-50">
      <ServiceTopBar
        canNavigateBack={true}
        onBackClick={() => navigate('/products')}
        onLogoutClick={handleLogout}
      />

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {!product ? (
          <div className="flex min-h-[55vh] flex-col items-center justify-center gap-4 rounded-xl border border-neutral-200 bg-white p-8 text-center">
            {isLoading ? (
              <div
                className="h-10 w-10 animate-spin rounded-full border-4 border-neutral-200 border-t-[#C2272C]"
                role="status"
                aria-label="Chargement du produit"
              />
            ) : (
              <>
                <p className="text-base text-neutral-600">Produit introuvable.</p>
                <button
                  type="button"
                  onClick={() => navigate('/products')}
                  className="cursor-pointer rounded-lg bg-[#C2272C] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#a62024]"
                >
                  Retour aux produits
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm md:grid-cols-2 md:p-8">
            <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100">
              <ProductImage
                src={product.imageUrl}
                alt={product.name}
                productId={product.id}
                className="h-full w-full object-cover"
              />
            </div>

            <div className="flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-4">
                  <h1 className="text-2xl font-bold text-black sm:text-3xl">{product.name}</h1>
                  <span className="shrink-0 whitespace-nowrap text-2xl font-bold tabular-nums text-[#C2272C]">
                    {product.price.toFixed(2)} $
                  </span>
                </div>

                <p className="mt-4 text-sm leading-relaxed text-neutral-600 sm:text-base">
                  {product.description}
                </p>
              </div>

              <div className="mt-8 border-t border-neutral-100 pt-6">
                <button
                  type="button"
                  onClick={() => navigate(`/order/${product.id}`)}
                  className="h-12 w-full cursor-pointer rounded-lg bg-[#C2272C] text-sm font-semibold text-white transition-colors hover:bg-[#a62024] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2272C]"
                >
                  Ajouter au panier
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
