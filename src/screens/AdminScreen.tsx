import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Database, Lock, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { ServiceTopBar } from '../components/ServiceTopBar';
import { ProductImage } from '../components/ProductImage';
import { useAuth } from '../context/AuthContext';
import { useProducts } from '../context/ProductContext';
import { useToast } from '../context/ToastContext';
import {
  createProduct,
  deleteProduct,
  fetchOrders,
  fetchUsers,
  updateOrderStatus,
  updateProduct,
} from '../services/api';
import type { Order, OrderStatus, Product, UserSummary } from '../types/models';

type AdminTab = 'products' | 'orders' | 'users';

const ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Shipped',
  'Delivered',
  'Refunded',
  'Cancelled',
];

export function AdminScreen() {
  const navigate = useNavigate();
  const { user, token, adminStatus, signInAsAdmin, claimAdminPassword, logout } = useAuth();
  const { products, dbStatus, refreshProducts } = useProducts();
  const { showToast } = useToast();

  const isAdmin = user?.role === 'admin' && Boolean(token);

  // Admin auth gate state
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Dashboard state
  const [activeTab, setActiveTab] = useState<AdminTab>('products');
  const [orders, setOrders] = useState<Order[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [productQuery, setProductQuery] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'All' | OrderStatus>('All');

  // Product modal state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [isSavingProduct, setIsSavingProduct] = useState(false);

  const loadAdminData = useCallback(async () => {
    if (!token || user?.role !== 'admin') return;
    setIsLoadingData(true);
    try {
      const [ordersRes, usersRes] = await Promise.all([
        fetchOrders(token),
        fetchUsers(token),
        refreshProducts(),
      ]);
      setOrders(ordersRes.orders);
      setUsers(usersRes.users);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur de chargement admin');
    } finally {
      setIsLoadingData(false);
    }
  }, [token, user?.role, refreshProducts, showToast]);

  useEffect(() => {
    if (isAdmin) {
      void loadAdminData();
    }
  }, [isAdmin, loadAdminData]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const handleAdminSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (adminPassword.trim().length < 4) {
      setAuthError('Choisissez un mot de passe d’au moins 4 caractères.');
      return;
    }
    if (adminPassword !== confirmPassword) {
      setAuthError('Les mots de passe ne correspondent pas.');
      return;
    }
    setAuthLoading(true);
    const res = await claimAdminPassword(adminPassword);
    setAuthLoading(false);
    if (res.ok) {
      showToast('Accès administrateur configuré');
      setAdminPassword('');
      setConfirmPassword('');
    } else {
      setAuthError(res.error ?? 'Échec de configuration');
    }
  };

  const handleAdminLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!adminPassword) {
      setAuthError('Saisissez le mot de passe administrateur.');
      return;
    }
    setAuthLoading(true);
    const res = await signInAsAdmin(adminPassword);
    setAuthLoading(false);
    if (res.ok) {
      showToast('Connecté à l’espace administrateur');
      setAdminPassword('');
    } else {
      setAuthError(res.error ?? 'Mot de passe administrateur incorrect.');
    }
  };

  const openNewProductModal = () => {
    setEditingProduct(null);
    setFormName('');
    setFormPrice('');
    setFormDescription('');
    setFormImageUrl('');
    setIsProductModalOpen(true);
  };

  const openEditProductModal = (product: Product) => {
    setEditingProduct(product);
    setFormName(product.name);
    setFormPrice(String(product.price));
    setFormDescription(product.description);
    setFormImageUrl(product.imageUrl);
    setIsProductModalOpen(true);
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const priceNum = Number(formPrice);
    if (!formName.trim() || !Number.isFinite(priceNum) || priceNum < 0) {
      showToast('Veuillez saisir un nom et un prix valide.');
      return;
    }
    setIsSavingProduct(true);
    try {
      if (editingProduct) {
        await updateProduct(
          editingProduct.id,
          {
            name: formName.trim(),
            price: priceNum,
            description: formDescription.trim(),
            imageUrl: formImageUrl.trim(),
          },
          token,
        );
        showToast('Produit mis à jour');
      } else {
        await createProduct(
          {
            name: formName.trim(),
            price: priceNum,
            description: formDescription.trim(),
            imageUrl: formImageUrl.trim(),
          },
          token,
        );
        showToast('Produit ajouté');
      }
      setIsProductModalOpen(false);
      await refreshProducts();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde');
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!token) return;
    try {
      await deleteProduct(product.id, token);
      showToast(`Produit "${product.name}" supprimé`);
      await refreshProducts();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Suppression impossible');
    }
  };

  const handleStatusChange = async (orderId: number, nextStatus: OrderStatus) => {
    if (!token) return;
    try {
      const { order } = await updateOrderStatus(orderId, nextStatus, token);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? order : o)));
      showToast(`Commande #${order.id} : ${order.status}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Mise à jour impossible');
    }
  };

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || String(p.id).includes(q),
    );
  }, [products, productQuery]);

  const filteredOrders = useMemo(() => {
    if (orderStatusFilter === 'All') return orders;
    return orders.filter((o) => o.status === orderStatusFilter);
  }, [orders, orderStatusFilter]);

  const totalRevenue = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'Cancelled')
        .reduce((sum, o) => sum + o.totalPrice, 0),
    [orders],
  );

  if (!isAdmin) {
    const needsFirstRunSetup = adminStatus ? !adminStatus.configured : false;

    return (
      <div className="min-h-screen bg-neutral-50">
        <ServiceTopBar
          canNavigateBack={true}
          onBackClick={() => navigate(user ? '/products' : '/login')}
          onLogoutClick={handleLogout}
        />

        <main className="mx-auto flex max-w-md flex-col items-center px-4 py-12">
          <div className="w-full rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-[#C2272C]">
              <Lock className="h-5 w-5" />
            </div>

            <h1 className="mt-4 text-xl font-bold text-black">
              {needsFirstRunSetup ? 'Configurer l’accès Admin' : 'Connexion Administrateur'}
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              {needsFirstRunSetup
                ? 'Définissez le mot de passe administrateur initial pour sécuriser le tableau de bord.'
                : 'Saisissez votre mot de passe administrateur pour gérer les produits et commandes.'}
            </p>

            {authError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {authError}
              </div>
            )}

            <form
              onSubmit={needsFirstRunSetup ? handleAdminSetupSubmit : handleAdminLoginSubmit}
              className="mt-6 space-y-4"
            >
              <div>
                <label
                  htmlFor="admin-password"
                  className="mb-1.5 block text-sm font-medium text-neutral-700"
                >
                  Mot de passe administrateur
                </label>
                <input
                  id="admin-password"
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
                />
              </div>

              {needsFirstRunSetup && (
                <div>
                  <label
                    htmlFor="admin-password-confirm"
                    className="mb-1.5 block text-sm font-medium text-neutral-700"
                  >
                    Confirmer le mot de passe
                  </label>
                  <input
                    id="admin-password-confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="h-12 w-full cursor-pointer rounded-full bg-[#C2272C] text-sm font-semibold text-white transition-colors hover:bg-[#a62024] disabled:opacity-60"
              >
                {authLoading
                  ? 'Vérification...'
                  : needsFirstRunSetup
                    ? 'Activer l’accès Admin'
                    : 'Accéder au panneau Admin'}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50">
      <ServiceTopBar
        canNavigateBack={true}
        onBackClick={() => navigate('/products')}
        onLogoutClick={handleLogout}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-black">
              Console Administrateur
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-600">
              <Database className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
              <span>{dbStatus?.reason ?? 'Base de test active'}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate font-mono text-neutral-500">
                {dbStatus?.supabaseUrl ?? 'https://nffuabmqclkzypcuzrdf.supabase.co/rest/v1'}
              </span>
            </p>
            {dbStatus?.hint && (
              <p className="mt-1 font-mono text-[11px] text-amber-700">
                SQL requis dans Supabase : {dbStatus.hint}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={openNewProductModal}
              className="flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-[#C2272C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#a62024]"
            >
              <Plus className="h-4 w-4" />
              Ajouter un produit
            </button>
          </div>
        </div>

        {/* 4-Column KPI Row */}
        <section aria-label="Indicateurs clés" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-neutral-200 bg-white p-4">
            <p className="text-xs font-medium text-neutral-500">Produits</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-black">{products.length}</p>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-4">
            <p className="text-xs font-medium text-neutral-500">Commandes</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-black">{orders.length}</p>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-4">
            <p className="text-xs font-medium text-neutral-500">Revenu total</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[#15803D]">
              {totalRevenue.toFixed(2)} $
            </p>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-4">
            <p className="text-xs font-medium text-neutral-500">Utilisateurs</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-black">{users.length}</p>
          </div>
        </section>

        {/* Segmented Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 pb-3">
          <div className="flex items-center gap-1 rounded-lg bg-neutral-200/70 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('products')}
              className={`cursor-pointer whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'products'
                  ? 'bg-white text-black shadow-sm'
                  : 'text-neutral-600 hover:text-black'
              }`}
            >
              Produits ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`cursor-pointer whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'orders'
                  ? 'bg-white text-black shadow-sm'
                  : 'text-neutral-600 hover:text-black'
              }`}
            >
              Commandes ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`cursor-pointer whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'users'
                  ? 'bg-white text-black shadow-sm'
                  : 'text-neutral-600 hover:text-black'
              }`}
            >
              Utilisateurs ({users.length})
            </button>
          </div>

          {activeTab === 'products' && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                type="search"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="Filtrer les produits..."
                aria-label="Filtrer les produits"
                className="h-10 w-full rounded-lg border border-neutral-300 bg-white pr-3 pl-9 text-sm text-black outline-none focus:border-[#C2272C]"
              />
            </div>
          )}

          {activeTab === 'orders' && (
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-neutral-200/70 p-1">
              {(['All', ...ORDER_STATUSES] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setOrderStatusFilter(status)}
                  className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    orderStatusFilter === status
                      ? 'bg-white text-black shadow-sm'
                      : 'text-neutral-600 hover:text-black'
                  }`}
                >
                  {status === 'All' ? 'Toutes' : status}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Data Tables */}
        {isLoadingData ? (
          <div className="flex h-48 items-center justify-center rounded-xl border border-neutral-200 bg-white">
            <div
              className="h-8 w-8 animate-spin rounded-full border-4 border-neutral-200 border-t-[#C2272C]"
              role="status"
              aria-label="Chargement des données"
            />
          </div>
        ) : activeTab === 'products' ? (
          <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
            {filteredProducts.length === 0 ? (
              <div className="p-8 text-center text-sm text-neutral-600">
                Aucun produit trouvé.
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Produit</th>
                    <th className="px-4 py-3 text-right">Prix</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredProducts.map((product) => (
                    <tr key={product.id} className="hover:bg-neutral-50/70">
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-neutral-500">
                        #{product.id}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <ProductImage
                            src={product.imageUrl}
                            alt={product.name}
                            className="h-10 w-10 shrink-0 rounded-md object-cover"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-black">{product.name}</p>
                            <p className="max-w-md truncate text-xs text-neutral-500">
                              {product.description}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-black whitespace-nowrap">
                        {product.price.toFixed(2)} $
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditProductModal(product)}
                            aria-label={`Modifier ${product.name}`}
                            className="cursor-pointer rounded-md p-2 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-black"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteProduct(product)}
                            aria-label={`Supprimer ${product.name}`}
                            className="cursor-pointer rounded-md p-2 text-neutral-600 transition-colors hover:bg-red-50 hover:text-[#C2272C]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : activeTab === 'orders' ? (
          <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
            {filteredOrders.length === 0 ? (
              <div className="p-8 text-center text-sm text-neutral-600">
                Aucune commande dans cette catégorie.
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
                    <th className="px-4 py-3">Commande</th>
                    <th className="px-4 py-3">Client</th>
                    <th className="px-4 py-3">Produit</th>
                    <th className="px-4 py-3 text-right">Qté</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-neutral-50/70">
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-neutral-600">
                        #{order.id}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-black">{order.customerName}</p>
                        <p className="text-xs text-neutral-500">
                          {order.address}
                          {order.phone ? ` · ${order.phone}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-neutral-800">{order.productName}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-neutral-700">
                        {order.quantity}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-black whitespace-nowrap">
                        {order.totalPrice.toFixed(2)} $
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Statut commande ${order.id}`}
                          value={order.status}
                          onChange={(e) =>
                            void handleStatusChange(order.id, e.target.value as OrderStatus)
                          }
                          className="h-9 cursor-pointer rounded-md border border-neutral-300 bg-white px-2 text-xs font-medium text-black outline-none focus:border-[#C2272C]"
                        >
                          {ORDER_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
            {users.length === 0 ? (
              <div className="p-8 text-center text-sm text-neutral-600">
                Aucun utilisateur enregistré.
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
                    <th className="px-4 py-3">Nom complet</th>
                    <th className="px-4 py-3">Identifiant / Email</th>
                    <th className="px-4 py-3">Rôle</th>
                    <th className="px-4 py-3 text-right">Inscription</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {users.map((u) => (
                    <tr key={u.email} className="hover:bg-neutral-50/70">
                      <td className="px-4 py-3 font-semibold text-black">{u.fullName}</td>
                      <td className="px-4 py-3 text-neutral-600">{u.email}</td>
                      <td className="px-4 py-3 text-xs font-medium text-neutral-700">
                        {u.role === 'admin' ? 'Administrateur' : 'Client'}
                      </td>
                      <td className="px-4 py-3 text-right text-xs tabular-nums text-neutral-500">
                        {new Date(u.createdAt).toLocaleDateString('fr-FR')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </main>

      {/* Product Add/Edit Modal */}
      {isProductModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 id="product-modal-title" className="text-lg font-bold text-black">
                {editingProduct ? 'Modifier le produit' : 'Ajouter un produit'}
              </h2>
              <button
                type="button"
                onClick={() => setIsProductModalOpen(false)}
                aria-label="Fermer"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="prod-name"
                  className="mb-1.5 block text-sm font-medium text-neutral-700"
                >
                  Nom du produit
                </label>
                <input
                  id="prod-name"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Ex: Casque Studio Pro"
                  className="h-11 w-full rounded-lg border border-neutral-300 px-3.5 text-sm text-black outline-none focus:border-[#C2272C]"
                />
              </div>

              <div>
                <label
                  htmlFor="prod-price"
                  className="mb-1.5 block text-sm font-medium text-neutral-700"
                >
                  Prix ($)
                </label>
                <input
                  id="prod-price"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={formPrice}
                  onChange={(e) => setFormPrice(e.target.value)}
                  placeholder="99.99"
                  className="h-11 w-full rounded-lg border border-neutral-300 px-3.5 text-sm tabular-nums text-black outline-none focus:border-[#C2272C]"
                />
              </div>

              <div>
                <label
                  htmlFor="prod-desc"
                  className="mb-1.5 block text-sm font-medium text-neutral-700"
                >
                  Description
                </label>
                <textarea
                  id="prod-desc"
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Description détaillée du produit..."
                  className="w-full rounded-lg border border-neutral-300 p-3 text-sm text-black outline-none focus:border-[#C2272C]"
                />
              </div>

              <div>
                <label
                  htmlFor="prod-image"
                  className="mb-1.5 block text-sm font-medium text-neutral-700"
                >
                  Image URL
                </label>
                <input
                  id="prod-image"
                  type="url"
                  value={formImageUrl}
                  onChange={(e) => setFormImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="h-11 w-full rounded-lg border border-neutral-300 px-3.5 text-sm text-black outline-none focus:border-[#C2272C]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="h-10 cursor-pointer rounded-lg border border-neutral-300 px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="h-10 cursor-pointer rounded-lg bg-[#C2272C] px-5 text-sm font-semibold text-white hover:bg-[#a62024] disabled:opacity-60"
                >
                  {isSavingProduct ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
