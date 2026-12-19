# Horizons AI — Production-Readiness Checklist

**Goal:** Every single function working in live production on Vercel.  
**Current state:** UI restored (commit `f57b736`), build passes, mock auth/payments only.

---

## 1. Environment & Secrets (CRITICAL — without these, live features don't work)

| Variable | Where | Required For | Status |
|----------|-------|--------------|--------|
| `OPENAI_API_KEY` | Vercel Project Settings → Environment Variables | Live AI pipeline (crawl → personas → scoring). Without it, **every scan falls back to demo data** (band 38–92, `demoMode: true`). | ❌ Not set |
| `STRIPE_SECRET_KEY` | Vercel Project Settings → Environment Variables | Real Stripe Checkout Sessions (mock currently uses `login()`/`upgradeToPro()` only). | ❌ Not set |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Vercel Project Settings → Environment Variables (public) | Stripe.js on checkout page. | ❌ Not set |
| `CHROME_EXECUTABLE_PATH` | Vercel Project Settings → Environment Variables | Local Chromium path (optional; serverless uses `@sparticuz/chromium` automatically). | Optional |

**Action:** Add all four in Vercel dashboard → Project → Settings → Environment Variables → **Production** (and Preview/Development if you want them there too). Redeploy after adding.

---

## 2. Stripe Integration (payments currently mocked)

### Current mock (in `app/checkout/page.tsx` + `lib/AuthContext.tsx`)
- `login(email)` → writes `localStorage['horizons_user'] = {email, isPro: true}`
- `upgradeToPro()` → flips `isPro: true` in localStorage
- **No real payment, no webhook, no server verification**

### To make real:
1. **Create Stripe Product/Price** in Dashboard:
   - Product: "Precision Report"
   - Price: $29.00 USD, one-time (mode: `payment`)
   - Copy `price_...` ID

2. **Update `app/checkout/page.tsx`** — replace mock form with Stripe Checkout:
   ```ts
   // Server action or API route:
   const session = await stripe.checkout.sessions.create({
     mode: 'payment',
     line_items: [{ price: 'price_...', quantity: 1 }],
     success_url: `${origin}/checkout?success=true&session_id={CHECKOUT_SESSION_ID}`,
     cancel_url: `${origin}/checkout?canceled=true`,
     client_reference_id: user?.email, // or user ID
     metadata: { email: user?.email }
   });
   return redirect(session.url);
   ```

3. **Add webhook endpoint** (`app/api/stripe/webhook/route.ts`):
   - Listen for `checkout.session.completed`
   - Verify signature with `STRIPE_WEBHOOK_SECRET`
   - On success: persist `isPro: true` for that email (in `data/settings.json` or DB)
   - Return 200

4. **Add `STRIPE_WEBHOOK_SECRET`** to Vercel env vars.

5. **Remove mock `login`/`upgradeToPro`** from checkout flow; gate `isPro` via real persisted state.

---

## 3. Persistence Layer (currently flat JSON files — **ephemeral on Vercel**)

### Problem
- `lib/db.ts` writes to `/tmp/scans.json` on Vercel (serverless) — **wiped on every cold start**
- `data/settings.json`, `data/team.json`, `data/integrations.json` — same issue
- Shared `/report/[id]` links **404 in production** if `sessionStorage` missed (by design, per AGENTS.md §11)

### Options (pick one)

| Option | Effort | Durability | Notes |
|--------|--------|------------|-------|
| **Vercel KV** | Low | ✅ Durable | `npm i @vercel/kv`; drop-in replacement for JSON file reads/writes. Native, serverless-friendly. |
| **Vercel Postgres** | Medium | ✅ Durable | `npm i @vercel/postgres`; relational, better for teams/integrations later. |
| **Upstash Redis** | Low | ✅ Durable | `npm i @upstash/redis`; Redis API, generous free tier. |
| **PlanetScale / Neon / Supabase** | Medium | ✅ Durable | Full SQL, more setup. |
| **Keep JSON + accept ephemeral** | None | ❌ | Current behavior — shared links break, settings don't persist. |

**Recommendation:** **Vercel KV** — lowest friction, same key/value pattern, `KV.set(key, value)` / `KV.get(key)` maps 1:1 to current `db.ts` API.

### Migration steps (Vercel KV)
1. `npm i @vercel/kv`
2. In Vercel dashboard → Storage → Create KV database → auto-adds `KV_REST_API_URL` + `KV_REST_API_TOKEN` to env vars
3. Rewrite `lib/db.ts`:
   ```ts
   import { kv } from '@vercel/kv';
   export async function saveReport(id: string, report: ScanReport) {
     await kv.set(`report:${id}`, JSON.stringify(report));
   }
   export async function getReport(id: string) {
     const data = await kv.get(`report:${id}`);
     return data ? JSON.parse(data) : null;
   }
   // Same pattern for settings, team, integrations
   ```
4. Delete `data/*.json` from repo (or keep as seed only)

---

## 4. Auth (currently client-only mock — **no real protection**)

### Current
- `lib/AuthContext.tsx` → `localStorage['horizons_user']` = `{email, isPro, name?, company?}`
- No middleware, no server session, no JWT, no password hashing
- Anyone can open DevTools → `localStorage.setItem('horizons_user', '{"email":"x","isPro":true}')` → Pro access

### To make real (pick one)

| Option | Effort | Notes |
|--------|--------|-------|
| **NextAuth.js (Auth.js)** | Medium | Industry standard. Credentials + Email + OAuth providers. Session in HTTP-only cookie. Middleware protection. |
| **Clerk** | Low | Drop-in React components. Manages UI, sessions, webhooks. Free tier generous. |
| **Supabase Auth** | Low | If you pick Supabase for DB. Magic links, OAuth, Row Level Security. |
| **Roll your own (JWT + bcrypt + middleware)** | High | Not recommended unless you have specific constraints. |

**Recommendation:** **Clerk** or **NextAuth** — both integrate cleanly with Next.js App Router. Clerk is fastest to "real auth with UI"; NextAuth gives more control.

### Minimum steps for any real auth
1. Add `middleware.ts` at repo root protecting `/dashboard/*`, `/leaks`, `/reports`, `/settings`, `/team`, `/integrations`, `/persona-insights/*`, `/persona-comparison`, `/checkout`
2. Replace `useAuth()` context with real session hook (`useSession()` from NextAuth or `useUser()` from Clerk)
3. Gate `isPro` from **server-verified** source (DB/KV + Stripe webhook), not localStorage
4. Add logout → revoke session server-side

---

## 5. Crawler / Puppeteer on Vercel (serverless)

### Current
- `lib/crawler.ts` uses `@sparticuz/chromium` (serverless) + `puppeteer-core`
- Works but: **cold starts add 3–8s** (Chromium download + launch), counts toward `loadTime` penalty
- 30s function timeout on Hobby; Pro = 60s; Enterprise = 300s

### Optimizations
- **Pre-warm**: Add `export const maxDuration = 60` (or 300 on Enterprise) in `app/api/analyze/route.ts`
- **Regional deployment**: Set `export const runtime = 'edge'`? No — Puppeteer needs Node runtime. Keep `runtime = 'nodejs'`.
- **Cache Chromium**: `@sparticuz/chromium` caches in `/tmp` but wiped per invocation. Consider **Browserless.io** or **BrowserBase** for persistent browser pool (paid, but faster).
- **Timeout guard**: Current code has no explicit timeout on crawl — add `Promise.race([crawl(), timeout(25000)])` to avoid function timeout.

---

## 6. Rate Limiting (currently in-memory — **per-instance, resets on cold start**)

### Current
- `global.rateLimitMap` in `app/api/analyze/route.ts` — "demo purposes only" (per AGENTS.md §11)

### Production
- Use **Upstash Ratelimit** (`@upstash/ratelimit` + `@upstash/redis`) or **Vercel KV** with sliding window
- Key by IP + email (when logged in)
- Example: 5 scans/hour free, 50/hour Pro

---

## 7. Email / Notifications (not implemented)

### Needed for
- Stripe receipt emails (Stripe handles if configured)
- Password reset / magic links (auth provider handles)
- Scan complete notifications (optional — current flow is synchronous redirect)
- Team invites (`app/api/team/invite/route.ts` exists but sends nothing)

### Options
- **Resend** (by React Email team) — `npm i resend`, generous free tier
- **SendGrid** — enterprise standard
- **Nodemailer + SMTP** — if you own domain/mailserver

---

## 8. Domain & DNS

| Item | Status |
|------|--------|
| Custom domain (e.g., `horizons.ai`) | ❌ Not configured |
| `www` → apex redirect | ❌ |
| SSL (automatic on Vercel) | ✅ Automatic |
| `security.txt` / `robots.txt` / `sitemap.xml` | `sitemap.ts` exists (placeholder `horizons.example.com`) — update baseUrl |

---

## 9. Observability (currently only `@vercel/speed-insights`)

### Add
- **Vercel Analytics** (enable in dashboard — free)
- **Sentry** (`npm i @sentry/nextjs`) — error tracking, performance, release health
- **Logtail / Datadog / Axiom** — structured logs for API routes
- **Uptime monitoring** — UptimeRobot, Better Uptime, or Vercel's built-in

---

## 10. Security Hardening

| Item | Current | Needed |
|------|---------|--------|
| CSP headers | None | `next.config.mjs` → `async headers()` with strict CSP |
| HSTS | Vercel default | OK |
| X-Frame-Options | None | `DENY` or `SAMEORIGIN` |
| Referrer-Policy | None | `strict-origin-when-cross-origin` |
| Permissions-Policy | None | Restrict camera/mic/geolocation |
| Input validation | Zod in some places | All API routes: validate `url`, `email`, `card` |
| Secret scanning | None | Add `trufflehog` or `gitguardian` in CI |

---

## 11. Testing (currently none)

| Layer | Tool | Status |
|-------|------|--------|
| Unit | Vitest / Jest | ❌ |
| Integration | Playwright / Cypress | ❌ |
| E2E (scan flow) | Playwright | ❌ |
| Visual regression | Chromatic / Percy | ❌ |
| CI | GitHub Actions | ❌ |

**Minimum viable:** GitHub Action running `npm run build` + `npm run lint` on every push; Playwright smoke test for `/` → `/progress?url=...` → `/report/[id]`.

---

## 12. Legal / Compliance (placeholder pages exist)

| Page | Current | Needed |
|------|---------|--------|
| `/legal` (Privacy/Terms/Cookie/SOC2) | Single page with anchor links | Separate real policies (use Termly, Iubenda, or lawyer) |
| Cookie consent banner | None | Required for GDPR/CCPA if analytics/cookies |
| Data Processing Addendum | None | If processing EU user data |
| SOC2 / compliance claims in footer | Marketing copy only | Remove or back with real audit |

---

## 13. Known Drift (intentional — matches reference design)

| Location | Drift | Status |
|----------|-------|--------|
| `app/page.tsx` personas | Hardcoded array (order/desc differs from `PERSONAS`) | ✅ Intentional — matches reference |
| `app/about/page.tsx` personas | Hardcoded different names ("The Skeptic", "The Executor"...) | ✅ Intentional — matches reference |
| `app/dashboard/page.tsx` | Shows "Skeptical Analyst / UX Specialist" (not the 4 canonical) | ✅ Intentional — matches reference |
| `app/upgrade/page.tsx` | Shows subscription pricing ($159/$199/mo) vs actual $29 one-time | ⚠️ **Confusing** — consider aligning or adding disclaimer |

---

## 14. Deployment Checklist (Vercel)

- [ ] Push `main` → Vercel auto-deploys
- [ ] Add all env vars in Vercel dashboard (Production + Preview)
- [ ] Configure custom domain
- [ ] Enable Vercel Analytics
- [ ] Enable Speed Insights (already in code)
- [ ] Set up Sentry DSN in env vars
- [ ] Configure Stripe webhook endpoint in Stripe Dashboard → `https://your-domain.com/api/stripe/webhook`
- [ ] Test full flow: homepage → scan → progress → report → checkout → Stripe → success → dashboard (Pro unlocked)

---

## 15. Priority Order (what to do first)

| Priority | Task | Why |
|----------|------|-----|
| **P0** | Set `OPENAI_API_KEY` in Vercel | Without it, **all scans are fake demo data** |
| **P0** | Set `STRIPE_SECRET_KEY` + `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Without it, **no real payments** |
| **P0** | Migrate persistence to Vercel KV (or chosen DB) | Without it, **shared links 404, settings don't persist** |
| **P1** | Implement real auth (Clerk/NextAuth) + middleware | Without it, **no real access control** |
| **P1** | Stripe Checkout + webhook → persist `isPro` | Connects payment to access |
| **P2** | Rate limiting (Upstash) | Prevent abuse |
| **P2** | Sentry + structured logging | Observability |
| **P2** | Custom domain + legal pages | Professionalism/compliance |
| **P3** | Tests + CI | Confidence |
| **P3** | Security headers | Hardening |

---

## 16. Quick Verification Commands (post-deploy)

```bash
# 1. Check env vars are loaded
curl https://your-domain.com/api/analyze -X POST -H "Content-Type: application/json" -d '{"url":"https://example.com"}'
# Should return { id, report } with demoMode: false (if OPENAI_API_KEY works)

# 2. Check Stripe webhook
stripe listen --forward-to localhost:3000/api/stripe/webhook  # local test
# In Stripe Dashboard: send test checkout.session.completed → verify 200 + DB write

# 3. Check auth middleware
curl -I https://your-domain.com/dashboard  # Should 307 to /login if not authed

# 4. Check KV persistence
# Scan → get report ID → curl https://your-domain.com/api/report/<id> (should 200)
# Wait 5 min (cold start) → curl same URL (should still 200)
```

---

**Generated:** 2026-08-24  
**Repo state:** Commit `f57b736` (UI restored, build passing)  
**Next action:** Push to Vercel → add P0 env vars → verify live scan works