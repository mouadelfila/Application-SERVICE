import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Minus, Plus } from 'lucide-react';
import { ServiceTopBar } from '../components/ServiceTopBar';
import { ProductImage } from '../components/ProductImage';
import { useAuth } from '../context/AuthContext';
import { useProducts } from '../context/ProductContext';
import { useToast } from '../context/ToastContext';
import { submitOrder } from '../services/api';

export function OrderScreen() {
  const { productId } = useParams<{ productId: string }>();
  const navigate = useNavigate();
  const { user, token, logout } = useAuth();
  const { getProductById } = useProducts();
  const { showToast } = useToast();

  const [name, setName] = useState(user?.fullName && user.fullName !== 'admin' ? user.fullName : '');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const numericId = Number(productId);
  const product = Number.isFinite(numericId) ? getProductById(numericId) : undefined;

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const totalAmount = product ? Number((product.price * quantity).toFixed(2)) : 0;

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!product || !token) return;

    if (!name.trim() || !address.trim()) {
      showToast('Remplissez les champs');
      return;
    }

    setIsSubmitting(true);
    try {
      const { order } = await submitOrder(
        {
          productId: product.id,
          quantity,
          customerName: name.trim(),
          address: address.trim(),
          phone: phone.trim(),
        },
        token,
      );
      showToast(`Commande #${order.id} validée pour ${order.totalPrice.toFixed(2)} $`);
      navigate('/products', { replace: true });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur lors de la commande');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50">
      <ServiceTopBar
        canNavigateBack={true}
        onBackClick={() => navigate(-1)}
        onLogoutClick={handleLogout}
      />

      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        {!product ? (
          <div className="flex min-h-[55vh] flex-col items-center justify-center gap-4 rounded-xl border border-neutral-200 bg-white p-8 text-center">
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
          <form
            onSubmit={handleConfirm}
            className="space-y-6 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-8"
          >
            <h1 className="text-xl font-bold text-black">Récapitulatif</h1>

            <div className="flex flex-col gap-4 rounded-xl bg-neutral-100 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <ProductImage
                  src={product.imageUrl}
                  alt={product.name}
                  productId={product.id}
                  className="h-20 w-20 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0">
                  <p className="font-bold text-black">{product.name}</p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#C2272C]">
                    {product.price.toFixed(2)} $ / unité
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 sm:justify-end">
                <div className="flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-2 py-1">
                  <button
                    type="button"
                    aria-label="Diminuer la quantité"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-neutral-700 hover:bg-neutral-100"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center text-sm font-bold tabular-nums text-black">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Augmenter la quantité"
                    onClick={() => setQuantity((q) => Math.min(99, q + 1))}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-neutral-700 hover:bg-neutral-100"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <span className="text-lg font-bold tabular-nums text-black">
                  {totalAmount.toFixed(2)} $
                </span>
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
                  className="h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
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
                  className="h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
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
                  className="h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="h-12 w-full cursor-pointer rounded-full bg-[#4CAF50] text-sm font-semibold text-white transition-colors hover:bg-[#43A047] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4CAF50] disabled:opacity-60"
              >
                {isSubmitting ? 'Validation...' : `Confirmer la commande (${totalAmount.toFixed(2)} $)`}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
