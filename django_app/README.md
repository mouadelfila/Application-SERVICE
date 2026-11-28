# ApplicationService (Python Django)

A full-stack Python **Django** e-commerce web application matching the ApplicationService React + Express experience (authentication, product catalog, ordering, and admin console) using SQLite out of the box.

## Setup & Run Locally

1. **Create and activate a virtual environment**
   ```bash
   cd django_app
   python -m venv .venv
   # macOS / Linux:
   source .venv/bin/activate
   # Windows (PowerShell):
   # .venv\Scripts\Activate.ps1
   ```

2. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

3. **Configure environment (optional)**
   ```bash
   cp .env.example .env
   ```
   - `DJANGO_SECRET_KEY`: Set a persistent random secret key for production.
   - `ADMIN_PASSCODE`: Optional passcode for `/admin/` access. If left blank, `/admin/` lets you set an initial admin password on first run.

4. **Run database migrations & seed starter products**
   ```bash
   python manage.py migrate
   python manage.py seed_shop
   ```

5. **Start the development server**
   ```bash
   python manage.py runserver 8000
   ```
   Open **http://127.0.0.1:8000** in your browser.

## Key Routes

- `/login/` — Customer / Admin sign in
- `/signup/` — Create a new customer account
- `/products/` — Product catalog with live search
- `/product/<id>/` — Product details
- `/order/<id>/` — Quantity selector & checkout
- `/admin/` — Admin console (Products, Orders, Users & KPIs)
- `/superadmin/` — Built-in Django admin (`python manage.py createsuperuser`)

## Demo Customer Account (created by `seed_shop`)

- **Email**: `client@exemple.com`
- **Password**: `client123`
