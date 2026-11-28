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
    <div className="min-h-screen bg-white">
      <ServiceTopBar
        canNavigateBack={true}
        onBackClick={() => navigate('/products')}
        onLogoutClick={handleLogout}
      />

      <main className="mx-auto max-w-3xl pb-8">
        {!product ? (
          <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6 text-center">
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
          <div>
            <div className="h-[300px] w-full overflow-hidden bg-neutral-100">
              <ProductImage
                src={product.imageUrl}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            </div>

            <div className="p-4 md:p-6">
              <div className="flex items-center justify-between gap-4">
                <h1 className="text-2xl font-bold text-black">{product.name}</h1>
                <span className="shrink-0 whitespace-nowrap text-2xl font-bold tabular-nums text-[#C2272C]">
                  {product.price} $
                </span>
              </div>

              <p className="mt-2 text-sm leading-relaxed text-neutral-600 md:text-base">
                {product.description}
              </p>

              <button
                type="button"
                onClick={() => navigate(`/order/${product.id}`)}
                className="mt-8 w-full cursor-pointer rounded-lg bg-[#C2272C] py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#a62024] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2272C]"
              >
                Ajouter au panier
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
