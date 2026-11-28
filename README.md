# ApplicationService

A React + TypeScript + Tailwind CSS web application rewritten from the original Android Jetpack Compose `Application-SERVICE` project.

## Features

- **Authentication**: Login and Sign Up screens with persistent session and user account storage (`localStorage`), including the `admin` / `admin` quick login bypass from the original app.
- **Product Catalog**: Fetches products from `https://dummyjson.com/products` (sorted by price ascending), caches them locally, and falls back to the bundled product catalog if offline.
- **Product Details**: Displays full product photography, price, description, and an action to proceed to ordering.
- **Order Checkout**: Shows order summary, customer delivery form (full name, delivery address, phone), and order validation feedback.

## Development

```bash
npm install
npm run dev
```

## Build & Lint

```bash
npm run build
npm run lint
```
