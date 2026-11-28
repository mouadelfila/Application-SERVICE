from decimal import Decimal
from django.core.management.base import BaseCommand
from shop.models import Order, Product, User


class Command(BaseCommand):
    help = "Seed initial demo products, customer user, and sample order."

    def handle(self, *args, **options):
        if Product.objects.count() == 0:
            starter_products = [
                {
                    "name": "Casque Audio Studio",
                    "price": Decimal("79.99"),
                    "description": "Son haute fidélité",
                    "image_url": "/static/assets/aistudio/image_58bc32d1.png",
                    "sku": "SKU-1001",
                },
                {
                    "name": "Montre Connectée Sport",
                    "price": Decimal("129.00"),
                    "description": "Suivi santé et GPS",
                    "image_url": "/static/assets/aistudio/image_63cd81d0.png",
                    "sku": "SKU-1002",
                },
                {
                    "name": "Enceinte Bluetooth Compacte",
                    "price": Decimal("49.50"),
                    "description": "Autonomie 12 heures",
                    "image_url": "/static/assets/aistudio/image_84a41fea.png",
                    "sku": "SKU-1003",
                },
                {
                    "name": "Clavier Mécanique Pro",
                    "price": Decimal("109.00"),
                    "description": "Switches tactiles",
                    "image_url": "/static/assets/aistudio/image_9193849c.png",
                    "sku": "SKU-1004",
                },
                {
                    "name": "Sac à Dos Urbain",
                    "price": Decimal("64.00"),
                    "description": 'Compartiment PC 16"',
                    "image_url": "/static/assets/aistudio/image_a666bb54.png",
                    "sku": "SKU-1005",
                },
            ]
            for item in starter_products:
                Product.objects.create(**item)
            self.stdout.write(self.style.SUCCESS("Seeded 5 starter products."))

        client_user, created = User.objects.get_or_create(
            email="client@exemple.com",
            defaults={
                "first_name": "Camille",
                "last_name": "Laurent",
                "phone": "+33 6 12 34 56 78",
                "is_admin": False,
            },
        )
        if created:
            client_user.set_password("client123")
            client_user.save()
            self.stdout.write(self.style.SUCCESS("Created demo customer client@exemple.com."))

        first_product = Product.objects.first()
        if Order.objects.count() == 0 and first_product:
            Order.objects.create(
                user=client_user,
                product=first_product,
                product_name=first_product.name,
                unit_price=first_product.price,
                quantity=1,
                total_price=first_product.price,
                customer_name=client_user.full_name,
                address="12 Rue de la République, Lyon",
                phone=client_user.phone,
                status=Order.STATUS_PENDING,
            )
            self.stdout.write(self.style.SUCCESS("Created 1 sample order."))
