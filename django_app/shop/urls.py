from django.urls import path
from . import views

urlpatterns = [
    path("", views.home_redirect, name="home"),
    path("login/", views.login_view, name="login"),
    path("signup/", views.signup_view, name="signup"),
    path("logout/", views.logout_view, name="logout"),
    path("products/", views.products_view, name="products"),
    path("product/<int:product_id>/", views.product_detail_view, name="product_detail"),
    path("order/<int:product_id>/", views.order_view, name="order"),
    path("admin/", views.admin_console_view, name="admin_console"),
    path("admin/products/save/", views.admin_product_save, name="admin_product_save"),
    path("admin/products/<int:product_id>/delete/", views.admin_product_delete, name="admin_product_delete"),
    path("admin/orders/<int:order_id>/status/", views.admin_order_status, name="admin_order_status"),
    path("admin/users/<int:user_id>/toggle/", views.admin_user_toggle, name="admin_user_toggle"),
]
