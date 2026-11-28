import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ServiceTopBar } from '../components/ServiceTopBar';
import { ProductImage } from '../components/ProductImage';
import { useAuth } from '../context/AuthContext';
import { useProducts } from '../context/ProductContext';
import { useToast } from '../context/ToastContext';

export function OrderScreen() {
  const { productId } = useParams<{ productId: string }>();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { getProductById } = useProducts();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');

  const numericId = Number(productId);
  const product = Number.isFinite(numericId) ? getProductById(numericId) : undefined;

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const handleConfirm = (e: FormEvent) => {
    e.preventDefault();
    if (!product) return;

    if (name.trim() && address.trim()) {
      showToast(`Commande validée pour ${product.price} $`);
      navigate('/products', { replace: true });
    } else {
      showToast('Remplissez les champs');
    }
  };

  return (
    <div className="min-h-screen bg-white">
      <ServiceTopBar
        canNavigateBack={true}
        onBackClick={() => navigate(-1)}
        onLogoutClick={handleLogout}
      />

      <main className="mx-auto max-w-3xl p-4 md:p-6">
        {!product ? (
          <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
            <p className="text-base text-neutral-600">Produit introuvable.</p>
            <button
              type="button"
              onClick={() => navigate('/products')}
              className="cursor-pointer rounded-lg bg-[#C2272C] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#a62024]"
            >
              Retour aux produits
            </button>
          </div>
        ) : (
          <form onSubmit={handleConfirm} className="space-y-4">
            <h1 className="text-xl font-bold text-black">Récapitulatif</h1>

            <div className="flex h-[100px] items-center gap-4 rounded-xl bg-neutral-100 p-2.5">
              <ProductImage
                src={product.imageUrl}
                alt={product.name}
                className="h-20 w-20 shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-black">{product.name}</p>
                <p className="mt-1 font-semibold tabular-nums text-[#C2272C]">
                  {product.price} $
                </p>
              </div>
            </div>

            <hr className="border-neutral-200" />

            <h2 className="text-base font-bold text-black">Vos coordonnées</h2>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="order-fullname"
                  className="mb-1.5 block text-sm font-medium text-neutral-700"
                >
                  Nom complet
                </label>
                <input
                  id="order-fullname"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nom complet"
                  className="h-12 w-full rounded-lg border border-neutral-400 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
                />
              </div>

              <div>
                <label
                  htmlFor="order-address"
                  className="mb-1.5 block text-sm font-medium text-neutral-700"
                >
                  Adresse de livraison
                </label>
                <input
                  id="order-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Adresse de livraison"
                  className="h-12 w-full rounded-lg border border-neutral-400 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
                />
              </div>

              <div>
                <label
                  htmlFor="order-phone"
                  className="mb-1.5 block text-sm font-medium text-neutral-700"
                >
                  Téléphone
                </label>
                <input
                  id="order-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Téléphone"
                  className="h-12 w-full rounded-lg border border-neutral-400 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
                />
              </div>
            </div>

            <div className="pt-4">
              <button
                type="submit"
                className="h-[50px] w-full cursor-pointer rounded-full bg-[#4CAF50] text-sm font-semibold text-white transition-colors hover:bg-[#43A047] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4CAF50]"
              >
                Confirmer la commande
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
