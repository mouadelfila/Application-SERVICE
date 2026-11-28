import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Database,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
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
  updateUserAdminRole,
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
  const {
    user,
    token,
    adminStatus,
    login,
    signInAsAdmin,
    claimAdminPassword,
    logout,
  } = useAuth();
  const { products, dbStatus, refreshProducts } = useProducts();
  const { showToast } = useToast();

  const isAdmin = Boolean(user?.isAdmin && user?.role === 'admin' && token);
  const isLoggedInNonAdmin = Boolean(user && !user.isAdmin);

  // Admin auth gate state
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Dashboard state
  const [activeTab, setActiveTab] = useState<AdminTab>('products');
  const [orders, setOrders] = useState<Order[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [hasIsAdminColumn, setHasIsAdminColumn] = useState<boolean>(false);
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
    if (!token || !user?.isAdmin) return;
    setIsLoadingData(true);
    try {
      const [ordersRes, usersRes] = await Promise.all([
        fetchOrders(token),
        fetchUsers(token),
        refreshProducts(),
      ]);
      setOrders(ordersRes.orders);
      setUsers(usersRes.users);
      setHasIsAdminColumn(Boolean(usersRes.hasIsAdminColumn));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur de chargement admin');
    } finally {
      setIsLoadingData(false);
    }
  }, [token, user?.isAdmin, refreshProducts, showToast]);

  useEffect(() => {
    if (isAdmin) {
      void loadAdminData();
    }
  }, [isAdmin, loadAdminData]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const handleDbAdminLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!adminEmail.trim() || !adminPassword) {
      setAuthError('Saisissez votre email administrateur et mot de passe.');
      return;
    }
    setAuthLoading(true);
    const res = await login(adminEmail.trim(), adminPassword);
    setAuthLoading(false);
    if (!res.ok) {
      setAuthError(res.error ?? 'Email ou mot de passe incorrect.');
      return;
    }
    if (!res.isAdmin) {
      logout();
      setAuthError("Accès refusé : ce compte n'a pas is_admin = true dans Supabase.");
      return;
    }
    showToast('Connecté à l’espace administrateur');
    setAdminPassword('');
  };

  const handleAdminSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (adminPassword.trim().length < 6) {
      setAuthError('Choisissez un mot de passe d’au moins 6 caractères.');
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

  const handleAdminPasscodeLoginSubmit = async (e: FormEvent) => {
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
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: order.status } : o)));
      showToast(`Commande #${order.id} : ${order.status}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Mise à jour impossible');
    }
  };

  const handleToggleUserAdmin = async (target: UserSummary) => {
    if (!token || !target.id) return;
    try {
      const nextIsAdmin = !target.isAdmin;
      await updateUserAdminRole(target.id, nextIsAdmin, token);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === target.id
            ? { ...u, isAdmin: nextIsAdmin, role: nextIsAdmin ? 'admin' : 'user' }
            : u,
        ),
      );
      showToast(
        nextIsAdmin
          ? `${target.email} promu administrateur`
          : `Droits admin retirés pour ${target.email}`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Mise à jour du rôle impossible');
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

  // Strict RBAC gate: signed-in non-admin users are denied immediately
  if (isLoggedInNonAdmin) {
    return (
      <div className="min-h-screen bg-neutral-50">
        <ServiceTopBar
          canNavigateBack={true}
          onBackClick={() => navigate('/products')}
          onLogoutClick={handleLogout}
        />

        <main className="mx-auto flex max-w-md flex-col items-center px-4 py-12">
          <div className="w-full rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm sm:p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-[#C2272C]">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-xl font-bold text-black">Accès refusé (403)</h1>
            <p className="mt-2 text-sm text-neutral-600">
              Le compte <span className="font-semibold text-black">{user?.email}</span> ne dispose
              pas des droits administrateur (<code className="font-mono text-xs">is_admin</code>).
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => navigate('/products', { replace: true })}
                className="h-11 w-full cursor-pointer rounded-full bg-[#C2272C] text-sm font-semibold text-white transition-colors hover:bg-[#a62024]"
              >
                Retour au catalogue
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="h-11 w-full cursor-pointer rounded-full border border-neutral-300 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50"
              >
                Changer de compte
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!isAdmin) {
    const dbAdminReady = Boolean(adminStatus?.hasIsAdminColumn && adminStatus.source === 'db');
    const needsFirstRunSetup = Boolean(adminStatus && !adminStatus.configured && !dbAdminReady);

    return (
      <div className="min-h-screen bg-neutral-50">
        <ServiceTopBar
          canNavigateBack={true}
          onBackClick={() => navigate('/login')}
          onLogoutClick={handleLogout}
        />

        <main className="mx-auto flex max-w-md flex-col items-center px-4 py-12">
          <div className="w-full rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-[#C2272C]">
              <Lock className="h-5 w-5" />
            </div>

            <h1 className="mt-4 text-xl font-bold text-black">
              {dbAdminReady
                ? 'Connexion Administrateur'
                : needsFirstRunSetup
                  ? 'Configurer l’accès Admin'
                  : 'Connexion Administrateur'}
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              {dbAdminReady
                ? 'Connectez-vous avec un compte Supabase ayant is_admin = true.'
                : needsFirstRunSetup
                  ? 'Définissez le mot de passe administrateur initial ou ajoutez la colonne is_admin dans Supabase.'
                  : 'Saisissez le mot de passe administrateur pour accéder à la console.'}
            </p>

            {adminStatus && !adminStatus.hasIsAdminColumn && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">Colonne is_admin absente de public.users</p>
                <p className="mt-1">Exécutez ce SQL dans Supabase pour vérifier is_admin en base :</p>
                <pre className="mt-1.5 overflow-x-auto rounded bg-white/80 p-2 font-mono text-[11px] text-neutral-800">
                  ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;
                </pre>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {authError}
              </div>
            )}

            {dbAdminReady ? (
              <form onSubmit={handleDbAdminLoginSubmit} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="admin-email"
                    className="mb-1.5 block text-sm font-medium text-neutral-700"
                  >
                    Email administrateur
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@exemple.com"
                    className="h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-password"
                    className="mb-1.5 block text-sm font-medium text-neutral-700"
                  >
                    Mot de passe
                  </label>
                  <input
                    id="admin-password"
                    type="password"
                    required
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-base text-black outline-none transition-colors focus:border-[#C2272C] focus:ring-1 focus:ring-[#C2272C]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="h-12 w-full cursor-pointer rounded-full bg-[#C2272C] text-sm font-semibold text-white transition-colors hover:bg-[#a62024] disabled:opacity-60"
                >
                  {authLoading ? 'Vérification...' : 'Accéder au panneau Admin'}
                </button>
              </form>
            ) : (
              <form
                onSubmit={
                  needsFirstRunSetup ? handleAdminSetupSubmit : handleAdminPasscodeLoginSubmit
                }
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
            )}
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
              <span>{dbStatus?.reason ?? 'Base cloud active'}</span>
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
                            productId={product.id}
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
          <div className="space-y-4">
            {!hasIsAdminColumn && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                <p className="font-semibold">
                  Activez la colonne is_admin dans Supabase pour gérer les rôles par utilisateur :
                </p>
                <pre className="mt-2 overflow-x-auto rounded bg-white/80 p-2.5 font-mono text-[11px] text-neutral-800">
                  ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;
                </pre>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
              {users.length === 0 ? (
                <div className="p-8 text-center text-sm text-neutral-600">
                  Aucun utilisateur enregistré.
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
                      <th className="px-4 py-3">Prénom & Nom</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Téléphone</th>
                      <th className="px-4 py-3">isAdmin</th>
                      <th className="px-4 py-3 text-right">Inscription</th>
                      {hasIsAdminColumn && <th className="px-4 py-3 text-right">Droits</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {users.map((u) => (
                      <tr key={u.email} className="hover:bg-neutral-50/70">
                        <td className="px-4 py-3 font-semibold text-black">{u.fullName}</td>
                        <td className="px-4 py-3 text-neutral-600">{u.email}</td>
                        <td className="px-4 py-3 font-mono text-xs text-neutral-600">
                          {u.phone || '—'}
                        </td>
                        <td className="px-4 py-3">
                          {u.isAdmin ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-[#C2272C]">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Admin
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-neutral-600">Client</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-xs tabular-nums text-neutral-500">
                          {new Date(u.createdAt).toLocaleDateString('fr-FR')}
                        </td>
                        {hasIsAdminColumn && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              disabled={!u.id || u.email === user?.email}
                              onClick={() => void handleToggleUserAdmin(u)}
                              className="cursor-pointer rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {u.isAdmin ? 'Retirer Admin' : 'Passer Admin'}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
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
                  maxLength={59}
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
                  className="mb-1.5 flex items-center justify-between text-sm font-medium text-neutral-700"
                >
                  <span>Description</span>
                  <span className="text-xs font-normal text-neutral-400">
                    {formDescription.length}/25
                  </span>
                </label>
                <textarea
                  id="prod-desc"
                  rows={2}
                  maxLength={25}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Description courte (max 25 car.)"
                  className="w-full rounded-lg border border-neutral-300 p-3 text-sm text-black outline-none focus:border-[#C2272C]"
                />
              </div>

              <div>
                <label
                  htmlFor="prod-image"
                  className="mb-1.5 flex items-center justify-between text-sm font-medium text-neutral-700"
                >
                  <span>Image URL</span>
                  <span className="text-xs font-normal text-neutral-400">
                    {formImageUrl.length}/38
                  </span>
                </label>
                <input
                  id="prod-image"
                  type="url"
                  maxLength={38}
                  value={formImageUrl}
                  onChange={(e) => setFormImageUrl(e.target.value)}
                  placeholder="https://... (max 38 car.)"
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
