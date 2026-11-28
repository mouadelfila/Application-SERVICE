# ApplicationService

A full-stack e-commerce web application (**React + TypeScript + Tailwind CSS + Express**) connected to **Supabase REST**, rewritten from the original Android Jetpack Compose `Application-SERVICE` repository.

> **Important Note About Android Studio vs. Node.js**  
> This project was rewritten from Android (Kotlin/Gradle) into a **Node.js + React web application**. Because it no longer contains Gradle/Kotlin Android source files, you run it using **Node.js and npm** (either from your system terminal, VS Code, or the built-in terminal inside Android Studio).  
> If you want to preview or ship it as an Android app on a phone/emulator, see the [Running Inside Android Studio (WebView / Emulator)](#running-inside-android-studio-webview--emulator) section below—your Supabase API key still stays safely on the Node.js server, never inside the Android APK.

---

## 1. Prerequisites

- **Node.js 22+** and **npm 10+** ([nodejs.org](https://nodejs.org/))
- A **Supabase project** with your REST URL and API key (`service_role` / `sb_secret_...`)

---

## 2. Step-by-Step Setup After Downloading

### Step 1: Extract and Open the Project
1. Download and unzip the project archive.
2. Open a terminal in the project root folder (or open the folder in VS Code / Android Studio's **Terminal** tab).

### Step 2: Install Dependencies
```bash
npm install
```

### Step 3: Create Your `.env` File (API Keys & Secrets)
Copy `.env.example` to `.env` in the project root (`.env` is already listed in `.gitignore` so it will never be committed to Git):

```bash
cp .env.example .env
```

Edit `.env` and fill in your credentials:

```env
SUPABASE_URL=https://nffuabmqclkzypcuzrdf.supabase.co/rest/v1
SUPABASE_KEY=your_supabase_secret_or_anon_key_here
ADMIN_PASSCODE=choose_a_strong_admin_password
```

| Variable | Required | Description |
| :--- | :--- | :--- |
| `SUPABASE_URL` | Yes | Your Supabase PostgREST base URL (`/rest/v1`). |
| `SUPABASE_KEY` | Yes | Server-side Supabase API key (`sb_secret_...` or `service_role`). Kept strictly on the backend and never exposed to the browser. |
| `ADMIN_PASSCODE` | Recommended | Password for the `/admin` console. If omitted, `/admin` shows a one-time first-run password setup screen (stored in server memory until restart). |

### Step 4: Grant Supabase Table & Sequence Permissions
In your **Supabase Dashboard → SQL Editor**, make sure the `service_role` (or whichever role matches your key) has full read/write permissions on tables and auto-increment sequences:

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
```

---

## 3. Running the Application Locally

### Option A: Development Mode (with `.env`)
Under Node.js 22+, load `.env` directly when starting the server:

**macOS / Linux:**
```bash
npx tsx --env-file=.env server.ts
```

**Windows (PowerShell):**
```powershell
Get-Content .env | ForEach-Object {
  if ($_ -match '^([^=]+)=(.*)$') { [System.Environment]::SetEnvironmentVariable($matches[1], $matches[2]) }
}
npm run dev
```

Open your browser to: **http://localhost:3000**

### Option B: Production Build
```bash
npm run build
NODE_ENV=production npx tsx --env-file=.env server.ts
```

### Verification Commands
```bash
npm run build
npm run lint
```

---

## 4. Running Inside Android Studio (WebView / Emulator)

Because this codebase is a full-stack web app, Android Studio cannot compile it directly as a Gradle module. To connect an Android app in Android Studio to this project:

1. Start the Node.js server locally (`http://localhost:3000`) or deploy it to a public HTTPS URL.
2. In a new Android Studio **Empty Views / Compose Activity** project:
   - Add `<uses-permission android:name="android.permission.INTERNET" />` to `AndroidManifest.xml`.
   - Load your deployed HTTPS URL in a `WebView` (with `settings.javaScriptEnabled = true` and `settings.domStorageEnabled = true`).
   - For local testing in the **Android Emulator**, point the `WebView` to `http://10.0.2.2:3000` (which maps to `localhost:3000` on your host machine) and enable `android:usesCleartextTraffic="true"` in `AndroidManifest.xml` for debug builds only.
3. **Never put `SUPABASE_KEY` inside the Android app**—the Android `WebView` talks only to your Node.js server, which keeps the API key private on the backend.

---

## 5. Using the Application

- **Sign Up (`/signup`) & Log In (`/login`)**:
  - Creates and authenticates users directly in your Supabase `public.users` table with `scrypt` password hashing.
  - Session tokens are signed on the server and held in browser memory.
- **Product Catalog (`/products`)**:
  - Displays active products from Supabase `public.products` and `public.product_images`, sorted by price ascending, with live search.
  - Products without a valid `http`/`https` image (or using placeholder domains like `cdn.example.com`) render a clean typographic product card.
- **Product Details (`/product/:id`) & Checkout (`/order/:id`)**:
  - View product details, choose quantity (`1–99`), enter delivery details, and submit orders directly into Supabase `public.orders` and `public.order_items`.
- **Admin Console (`/admin`)**:
  - Click **Admin** in the top navigation bar (or **Accès Espace Admin** on the login page).
  - Sign in with your `ADMIN_PASSCODE` (or set it on first run if `ADMIN_PASSCODE` is unset).
  - Manage **Products** (add, edit, delete/archive), **Orders** (filter and update statuses across `Pending`, `Confirmed`, `Shipped`, `Delivered`, `Refunded`, `Cancelled`), and view **Users**.
- **Chatbot Icon**:
  - Floating bottom-right button (`Assistant Service`) displaying a deployment-ready placeholder drawer.

---

## 6. Deploying & Security Best Practices

- In AI Studio or any cloud host, set `SUPABASE_KEY` and `ADMIN_PASSCODE` in **Settings → Secrets** (Environment Variables)—never commit `.env` to version control.
- Rotate your Supabase API key in the Supabase dashboard if it was ever shared in chat logs or screenshots.
