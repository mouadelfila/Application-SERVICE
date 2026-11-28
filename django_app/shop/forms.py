from urllib.parse import urlparse
from django import forms
from .models import Product, User


def validate_safe_image_url(value: str) -> str:
    url = (value or "").strip()
    if not url:
        return ""
    if url.startswith("/static/"):
        return url
    parsed = urlparse(url)
    if parsed.scheme in ("http", "https") and parsed.netloc:
        return url
    raise forms.ValidationError("URL d'image invalide (http://, https:// ou /static/... requis).")


class LoginForm(forms.Form):
    email = forms.EmailField(label="Email", max_length=78)
    password = forms.CharField(label="Mot de passe", widget=forms.PasswordInput)


class SignUpForm(forms.Form):
    first_name = forms.CharField(label="Prénom", max_length=30)
    last_name = forms.CharField(label="Nom", max_length=44)
    email = forms.EmailField(label="Email", max_length=78)
    phone = forms.CharField(label="Téléphone", max_length=26)
    password = forms.CharField(label="Mot de passe", min_length=6, widget=forms.PasswordInput)

    def clean_email(self) -> str:
        email = self.cleaned_data["email"].strip().lower()
        if User.objects.filter(email=email).exists():
            raise forms.ValidationError("Erreur: Cet email existe peut-être déjà.")
        return email


class OrderForm(forms.Form):
    quantity = forms.IntegerField(min_value=1, max_value=99, initial=1)
    customer_name = forms.CharField(label="Nom complet", max_length=120)
    address = forms.CharField(label="Adresse de livraison", max_length=255)
    phone = forms.CharField(label="Téléphone", max_length=26, required=False)


class ProductForm(forms.ModelForm):
    image_url = forms.CharField(required=False, max_length=255)

    class Meta:
        model = Product
        fields = ["name", "price", "description", "image_url"]

    def clean_price(self):
        price = self.cleaned_data["price"]
        if price < 0:
            raise forms.ValidationError("Le prix doit être positif.")
        return price

    def clean_image_url(self) -> str:
        return validate_safe_image_url(self.cleaned_data.get("image_url", ""))
