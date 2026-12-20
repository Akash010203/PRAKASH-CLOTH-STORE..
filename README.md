# Prakash Cloth Store — Full-Stack Fashion Commerce

Full-stack boutique storefront and store management portal powered by **Next.js App Router + Clerk + Supabase (`@supabase/server`) + Cloudinary CDN + Python FastAPI + Groq AI**.

---

## Security Highlights

- **Strict Admin Lock (`/admin`)**: Fails closed unless `ADMIN_EMAIL` (exact Gmail) and `ADMIN_PASSWORD` match via constant-time digest comparison (`timingSafeEqual` / `hmac.compare_digest`), signed with a 30-day `HttpOnly; SameSite=Lax; Secure` cookie, same-origin CSRF checks, and a **5-attempt / 15-minute IP brute-force lockout (`HTTP 429`)**.
- **Anti-Spam & Anti-Tampering**:
  - `POST /api/website-orders`: IP rate limit (`8` orders / 10 min), bot honeypot guard, strict quantity caps (`1-25`), and **server-computed unit prices** using live catalog prices & active store discounts (client-submitted prices are ignored).
  - `POST /api/chat`: IP rate limit (`15` messages / 5 min), prompt length & turn caps (`500` chars / `10` turns).
  - `POST /api/upload`: Admin-only, `5 MB` cap, extension + MIME + magic-byte signature validation (`JPG`, `PNG`, `WEBP`, `GIF` only — blocks SVG/HTML/script files).
  - `GET/PUT /api/users/me/saved`: Clerk JWT verified with array size caps and per-user rate limiting.
- **Security HTTP Headers**: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `noindex` on `/admin`.

---

## 1. Local Development

### Backend (`http://127.0.0.1:8000`)
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
uvicorn main:app --reload --port 8000
```

### Frontend (`http://localhost:3000`)
```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

---

## 2. Production Hosting: Render (Backend) + Vercel (Frontend)

### Step A: Supabase Tables (Required for Shared Cloud Persistence)
Open **Supabase Dashboard -> SQL Editor -> New Query**, paste `backend/supabase_schema.sql`, and click **Run** once. Both Vercel and Render will then automatically use your live Supabase PostgreSQL database.

### Step B: Deploy Backend on Render
1. Connect this repo in **Render -> New Blueprint** (uses `render.yaml`) or create a Web Service with **Root Directory: `backend`**, **Build Command: `pip install -r requirements.txt`**, and **Start Command: `uvicorn main:app --host 0.0.0.0 --port $PORT`**.
2. Set environment variables (`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `FRONTEND_ORIGIN` = your Vercel URL, `SUPABASE_*`, `CLERK_JWKS_URL`, `CLOUDINARY_*`, `GROQ_API_KEY`).
3. Verify `https://<your-render-service>.onrender.com/api/health` returns `"status": "ok"`.

### Step C: Deploy Frontend on Vercel
1. Import this repo in **Vercel**, set **Root Directory** to `frontend` (uses `frontend/vercel.json`).
2. Add environment variables from `frontend/.env.example`:
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` (same admin credentials)
   - `BACKEND_URL` & `NEXT_PUBLIC_API_URL` = `https://<your-render-service>.onrender.com`
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` (+ Clerk sign-in/up URLs)
   - `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER`
3. In **Clerk Dashboard -> Domains / Redirects**, add your Vercel production domain.
