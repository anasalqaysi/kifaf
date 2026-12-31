# Kifaf (`كِفاف`) — Specialty Cloud Cafe Platform

Full-stack, Arabic-first (RTL) e-commerce and operations platform built for **Kifaf**, a specialty cloud cafe based in Jazan, Saudi Arabia.

**Live Demo:** [https://kifaf.app](https://kifaf.app)

---

## Overview

Kifaf connects a mobile-first customer storefront with a real-time barista and operations dashboard, covering the full order lifecycle from customization and geofenced delivery checkout to inventory deduction and live order tracking:

- **Customer Storefront:** Browse specialty coffee, matcha, and dessert menus with product add-ons, discounts, pre-order scheduling, and instant availability checks.
- **Interactive Map Checkout:** Pin a delivery location on an OpenStreetMap-powered Leaflet map to validate coverage and compute delivery fees automatically, or choose free pickup.
- **Loyalty & Coupons:** Welcome points, per-order point earning, checkout redemption, and server-validated promo codes.
- **Live Order Tracking:** Real-time status updates with masked public tracking links, in-app notifications, and optional WhatsApp coordination.
- **Admin & Operations Dashboard:** Lazy-loaded `/admin` console for live order management (with audio chimes), menu & pricing controls, recipe-driven inventory, preparation batches, delivery zone polygon editing, customer management, coupons, and store settings.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, React Router v7 |
| **Maps & Geolocation** | Leaflet.js, OpenStreetMap tiles |
| **Backend & Database** | Supabase (PostgreSQL, Auth, Row Level Security, Realtime, Storage) |
| **Styling** | Custom Vanilla CSS3 Design System (RTL-native, responsive desktop/mobile) |
| **Testing & Linting** | Node.js Native Test Runner (`node --test`), Oxlint |
| **Hosting & Security** | Vercel with strict CSP, HSTS, `X-Frame-Options`, and `Permissions-Policy` headers |

---

## Key Engineering Highlights

### 1. PostgreSQL Row Level Security (RLS) & Isolated `private` Schema
- Sensitive validation helpers and triggers live inside a non-exposed `private` schema (`supabase/schema.sql`), preventing direct REST access and minimizing the attack surface.
- Public clients read catalog, availability, and coupon validation strictly through hardened `SECURITY DEFINER` RPCs (`get_public_menu_products`, `get_public_product_availability`, `validate_coupon`, `cancel_my_order`, `admin_set_order_status`).
- Anti-tampering trigger (`private.guard_customer_update`) prevents customers from escalating roles, editing loyalty points directly, or forging welcome bonuses; admin privileges are verified exclusively via Supabase Auth JWT/database state.
- `vercel.json` enforces a tight Content Security Policy (CSP), HSTS preload, `nosniff`, and clickjacking protection.

### 2. Zero-Cost Polygon Geofencing & Server-Verified Delivery Fees
- Implements a **Ray-Casting point-in-polygon** algorithm identically in both the client (`src/utils/deliveryZones.js`) and PostgreSQL (`private.point_in_polygon`) so delivery coverage and fees are verified server-side without paid geocoding APIs.
- Pairs polygon matching with **Haversine distance calculation** and prioritizes the cheapest matching zone when delivery polygons overlap.

### 3. Real-Time Operations & Dual-Channel Sync
- Combines **Supabase Realtime subscriptions** with debounced catalog refreshes and fallback polling (`src/store/useSupabaseSync.js`) to keep menus, availability, order statuses, and notifications in sync across unreliable mobile networks.
- Supports live order tracking, configurable audio chimes for incoming barista orders, and in-app toast alerts.

### 4. Recipe-Driven Inventory & Hierarchical Costing
- Bill-of-Materials (BOM) engine connects raw ingredients (with automatic unit conversion: `g ↔ kg`, `ml ↔ L`), semi-finished preparations, and product recipes.
- Calculates real-time maximum servings (`getMaxServings`), per-product cost breakdowns, atomic stock deduction on order placement, and clean stock/points rollback upon cancellation.

### 5. Graceful Local Demo Mode
- When `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are omitted or left as placeholders (`src/supabase.js`), the app seamlessly falls back to a local `localStorage`-backed mode so reviewers can explore the UI and flows immediately without external services.

---

## Project Structure

```text
kifaf/
├── public/                 # Static brand assets, PWA manifest, payment icons, sitemap
├── scripts/                # Asset generation scripts (favicons & app icons)
├── supabase/
│   ├── schema.sql          # Idempotent PostgreSQL schema, RLS policies, triggers & RPCs
│   └── email-templates/    # HTML templates for signup confirmation & password reset
├── src/
│   ├── admin/              # Lazy-loaded admin dashboard views & editors
│   ├── components/         # Shared UI (cart, checkout, auth modal, Leaflet map, toasts)
│   ├── pages/              # Storefront pages (home, account, order tracking, policies)
│   ├── store/              # State provider, seed data, mappers, sync & action hooks
│   ├── styles/             # Modular CSS stylesheets & responsive rules
│   ├── tests/              # Unit test suites (node --test)
│   ├── utils/              # Pure domain logic (pricing, costing, inventory, geofencing, crypto)
│   ├── Admin.jsx           # Thin admin router wrapper
│   ├── App.jsx             # Root router & error boundary
│   ├── Layout.jsx          # Header, footer, navigation & active order bar
│   └── supabase.js         # Supabase client initialization & offline fallback check
├── .env.example            # Environment variable template
├── vercel.json             # Security headers & SPA rewrite config
└── vite.config.js          # Vite build configuration
```

---

## Local Setup

### Prerequisites
- Node.js 20+ and npm

### 1. Clone & install dependencies
```bash
git clone https://github.com/your-username/kifaf.git
cd kifaf
npm install
```

### 2. Configure environment variables (optional)
```bash
cp .env.example .env
```
- **Offline / Demo Mode:** Leave `.env` unconfigured (or keep the placeholder values) to run locally using browser `localStorage`.
- **Live Supabase Mode:** Create a Supabase project, run `supabase/schema.sql` in the SQL Editor, and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env`.

### 3. Start the development server
```bash
npm run dev
```

---

## Testing & Code Quality

```bash
npm run lint   # Oxlint — 0 warnings and 0 errors
npm test       # Node.js native test runner — 67/67 unit tests across 15 suites
npm run build  # Production Vite build
```

Unit tests cover pricing and delivery fees, hierarchical costing, BOM inventory deduction and rollback, Ray-Casting geofencing, order notes sanitization, order status transitions, pre-order scheduling, payment helpers, notifications, audio alerts, tracking privacy, and PBKDF2 crypto utilities.

---

## Security & Privacy

- All sensitive credentials are loaded through environment variables (`.env` files are excluded from version control).
- Local fallback authentication uses salted **PBKDF2** hashing (`src/utils/cryptoUtils.js`).
- No raw card numbers or CVV values are collected or stored; hosted payment gateway verification is enforced through an adapter interface.
