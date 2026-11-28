import hmac
from decimal import Decimal
from django.conf import settings
from django.contrib import messages
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.decorators import login_required
from django.contrib.auth.hashers import check_password, make_password
from django.db.models import Q, Sum
from django.http import HttpRequest, HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST
from .forms import LoginForm, OrderForm, ProductForm, SignUpForm
from .models import AdminPasscodeConfig, Order, Product, User


def is_user_admin(user: User) -> bool:
    return bool(user.is_authenticated and (user.is_admin or user.is_superuser))


def has_admin_session(request: HttpRequest) -> bool:
    return bool(is_user_admin(request.user) or request.session.get("passcode_admin") is True)


def verify_admin_passcode(raw_passcode: str) -> bool:
    env_passcode = getattr(settings, "ADMIN_PASSCODE", "") or ""
    if env_passcode:
        return hmac.compare_digest(raw_passcode.encode("utf-8"), env_passcode.encode("utf-8"))
    cfg = AdminPasscodeConfig.objects.first()
    if cfg and cfg.passcode_hash:
        return check_password(raw_passcode, cfg.passcode_hash)
    return False


def home_redirect(request: HttpRequest) -> HttpResponse:
    if request.user.is_authenticated:
        return redirect("admin_console" if is_user_admin(request.user) else "products")
    return redirect("login")


def login_view(request: HttpRequest) -> HttpResponse:
    if request.user.is_authenticated:
        return redirect("admin_console" if is_user_admin(request.user) else "products")

    error_text = None
    form = LoginForm(request.POST or None)

    if request.method == "POST":
        if form.is_valid():
            email = form.cleaned_data["email"].strip().lower()
            password = form.cleaned_data["password"]
            user = authenticate(request, email=email, password=password)
            if user is not None:
                login(request, user)
                return redirect("admin_console" if is_user_admin(user) else "products")
            error_text = "Email ou mot de passe incorrect"
        else:
            error_text = "Veuillez saisir votre email et mot de passe."

    return render(request, "shop/login.html", {"form": form, "error_text": error_text})


def signup_view(request: HttpRequest) -> HttpResponse:
    if request.user.is_authenticated:
        return redirect("products")

    error_text = None
    form = SignUpForm(request.POST or None)

    if request.method == "POST":
        if form.is_valid():
            user = User.objects.create_user(
                email=form.cleaned_data["email"],
                first_name=form.cleaned_data["first_name"].strip(),
                last_name=form.cleaned_data["last_name"].strip(),
                phone=form.cleaned_data["phone"].strip(),
                password=form.cleaned_data["password"],
            )
            login(request, user)
            messages.success(request, "Compte créé, connexion...")
            return redirect("products")
        first_err = next(iter(form.errors.values()))[0] if form.errors else "Veuillez remplir tous les champs."
        error_text = str(first_err)

    return render(request, "shop/signup.html", {"form": form, "error_text": error_text})


def logout_view(request: HttpRequest) -> HttpResponse:
    request.session.pop("passcode_admin", None)
    logout(request)
    return redirect("login")


@login_required(login_url="login")
def products_view(request: HttpRequest) -> HttpResponse:
    query = request.GET.get("q", "").strip()
    products_qs = Product.objects.filter(is_active=True)
    if query:
        products_qs = products_qs.filter(
            Q(name__icontains=query) | Q(description__icontains=query)
        )
    products_list = list(products_qs.order_by("price", "id"))
    return render(
        request,
        "shop/products.html",
        {
            "products": products_list,
            "query": query,
            "is_admin": has_admin_session(request),
            "can_navigate_back": False,
        },
    )


@login_required(login_url="login")
def product_detail_view(request: HttpRequest, product_id: int) -> HttpResponse:
    product = get_object_or_404(Product, pk=product_id, is_active=True)
    return render(
        request,
        "shop/product_detail.html",
        {
            "product": product,
            "is_admin": has_admin_session(request),
            "can_navigate_back": True,
            "back_url": "products",
        },
    )


@login_required(login_url="login")
def order_view(request: HttpRequest, product_id: int) -> HttpResponse:
    product = get_object_or_404(Product, pk=product_id, is_active=True)
    initial_data = {
        "quantity": 1,
        "customer_name": request.user.full_name,
        "phone": request.user.phone,
    }
    form = OrderForm(request.POST or None, initial=initial_data)

    if request.method == "POST":
        if form.is_valid():
            qty = form.cleaned_data["quantity"]
            unit_price = product.price
            total_price = (unit_price * Decimal(qty)).quantize(Decimal("0.01"))
            order = Order.objects.create(
                user=request.user,
                product=product,
                product_name=product.name,
                unit_price=unit_price,
                quantity=qty,
                total_price=total_price,
                customer_name=form.cleaned_data["customer_name"].strip(),
                address=form.cleaned_data["address"].strip(),
                phone=form.cleaned_data["phone"].strip(),
                status=Order.STATUS_PENDING,
            )
            messages.success(
                request,
                f"Commande #{order.pk} validée pour {order.total_price:.2f} $",
            )
            return redirect("products")
        messages.error(request, "Remplissez les champs")

    return render(
        request,
        "shop/order.html",
        {
            "product": product,
            "form": form,
            "is_admin": has_admin_session(request),
            "can_navigate_back": True,
            "back_url": "product_detail",
            "back_arg": product.pk,
        },
    )


def admin_console_view(request: HttpRequest) -> HttpResponse:
    # Signed-in non-admin users are strictly denied (HTTP 403)
    if request.user.is_authenticated and not is_user_admin(request.user) and not request.session.get("passcode_admin"):
        return render(
            request,
            "shop/admin_denied.html",
            {"user_email": request.user.email, "can_navigate_back": True, "back_url": "products"},
            status=403,
        )

    if not has_admin_session(request):
        env_configured = bool(getattr(settings, "ADMIN_PASSCODE", ""))
        cfg = AdminPasscodeConfig.objects.first()
        db_admin_exists = User.objects.filter(Q(is_admin=True) | Q(is_superuser=True)).exists()
        needs_setup = not env_configured and not (cfg and cfg.passcode_hash) and not db_admin_exists
        auth_error = None

        if request.method == "POST":
            action = request.POST.get("action")
            if action == "setup" and needs_setup:
                pw = request.POST.get("password", "")
                confirm = request.POST.get("confirm_password", "")
                if len(pw.strip()) < 6:
                    auth_error = "Choisissez un mot de passe d’au moins 6 caractères."
                elif pw != confirm:
                    auth_error = "Les mots de passe ne correspondent pas."
                else:
                    AdminPasscodeConfig.objects.all().delete()
                    AdminPasscodeConfig.objects.create(passcode_hash=make_password(pw))
                    request.session["passcode_admin"] = True
                    messages.success(request, "Accès administrateur configuré")
                    return redirect("admin_console")
            elif action == "passcode_login":
                pw = request.POST.get("password", "")
                if verify_admin_passcode(pw):
                    request.session["passcode_admin"] = True
                    messages.success(request, "Connecté à l’espace administrateur")
                    return redirect("admin_console")
                auth_error = "Mot de passe administrateur incorrect."
            elif action == "db_login":
                email = request.POST.get("email", "").strip().lower()
                pw = request.POST.get("password", "")
                user = authenticate(request, email=email, password=pw)
                if user is not None and is_user_admin(user):
                    login(request, user)
                    messages.success(request, "Connecté à l’espace administrateur")
                    return redirect("admin_console")
                auth_error = "Email ou mot de passe administrateur incorrect."

        return render(
            request,
            "shop/admin_login.html",
            {
                "needs_setup": needs_setup,
                "db_admin_exists": db_admin_exists and not env_configured and not (cfg and cfg.passcode_hash),
                "auth_error": auth_error,
                "can_navigate_back": True,
                "back_url": "login",
            },
        )

    # Admin dashboard
    active_tab = request.GET.get("tab", "products")
    if active_tab not in ("products", "orders", "users"):
        active_tab = "products"

    product_query = request.GET.get("pq", "").strip()
    status_filter = request.GET.get("status", "All")

    products_qs = Product.objects.filter(is_active=True)
    if product_query:
        products_qs = products_qs.filter(
            Q(name__icontains=product_query) | Q(id__icontains=product_query)
        )
    products_list = list(products_qs.order_by("price", "id"))
    total_products_count = Product.objects.filter(is_active=True).count()

    orders_qs = Order.objects.all()
    if status_filter != "All":
        orders_qs = orders_qs.filter(status=status_filter)
    orders_list = list(orders_qs.order_by("-created_at", "-id"))
    all_orders_count = Order.objects.count()

    total_revenue = (
        Order.objects.exclude(status=Order.STATUS_CANCELLED).aggregate(total=Sum("total_price"))["total"]
        or Decimal("0.00")
    )

    users_list = list(User.objects.all().order_by("-date_joined"))

    return render(
        request,
        "shop/admin_console.html",
        {
            "active_tab": active_tab,
            "products": products_list,
            "total_products_count": total_products_count,
            "orders": orders_list,
            "all_orders_count": all_orders_count,
            "users": users_list,
            "total_revenue": total_revenue,
            "product_query": product_query,
            "status_filter": status_filter,
            "order_statuses": [choice[0] for choice in Order.STATUS_CHOICES],
            "is_admin": True,
            "can_navigate_back": True,
            "back_url": "products",
        },
    )


@require_POST
def admin_product_save(request: HttpRequest) -> HttpResponse:
    if not has_admin_session(request):
        return redirect("admin_console")

    product_id = (request.POST.get("product_id") or "").strip()
    if product_id and not product_id.isdigit():
        messages.error(request, "ID produit invalide.")
        return redirect("/admin/?tab=products")
    instance = get_object_or_404(Product, pk=int(product_id)) if product_id else None
    form = ProductForm(request.POST, instance=instance)
    if form.is_valid():
        saved = form.save()
        if not saved.sku:
            saved.sku = f"SKU-{saved.pk:04d}"
            saved.save(update_fields=["sku"])
        messages.success(request, "Produit mis à jour" if instance else "Produit ajouté")
    else:
        first_err = next(iter(form.errors.values()))[0] if form.errors else "Données produit invalides."
        messages.error(request, str(first_err))
    return redirect("/admin/?tab=products")


@require_POST
def admin_product_delete(request: HttpRequest, product_id: int) -> HttpResponse:
    if not has_admin_session(request):
        return redirect("admin_console")

    product = get_object_or_404(Product, pk=product_id)
    name = product.name
    product.is_active = False
    product.save(update_fields=["is_active"])
    messages.success(request, f'Produit "{name}" supprimé')
    return redirect("/admin/?tab=products")


@require_POST
def admin_order_status(request: HttpRequest, order_id: int) -> HttpResponse:
    if not has_admin_session(request):
        return redirect("admin_console")

    order = get_object_or_404(Order, pk=order_id)
    next_status = request.POST.get("status", "")
    valid_statuses = {choice[0] for choice in Order.STATUS_CHOICES}
    if next_status in valid_statuses:
        order.status = next_status
        order.save(update_fields=["status"])
        messages.success(request, f"Commande #{order.pk} : {order.status}")
    else:
        messages.error(request, "Statut de commande invalide.")
    return redirect("/admin/?tab=orders")


@require_POST
def admin_user_toggle(request: HttpRequest, user_id: int) -> HttpResponse:
    if not has_admin_session(request):
        return redirect("admin_console")

    target = get_object_or_404(User, pk=user_id)
    if request.user.is_authenticated and target.pk == request.user.pk and target.is_admin:
        messages.error(request, "Vous ne pouvez pas retirer vos propres droits administrateur.")
        return redirect("/admin/?tab=users")

    target.is_admin = not target.is_admin
    target.save(update_fields=["is_admin"])
    messages.success(
        request,
        f"{target.email} promu administrateur" if target.is_admin else f"Droits admin retirés pour {target.email}",
    )
    return redirect("/admin/?tab=users")
