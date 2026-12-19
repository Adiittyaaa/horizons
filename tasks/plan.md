# Implementation Plan: Horizons AI Production-Ready

## Overview

Transform Horizons AI from polished demo → production SaaS. All code changes are **complete and building** (commit `f57b736`). Remaining: **infrastructure provisioning + deployment verification**.

## Dependency Graph

```
Vercel Project (exists)
    │
    ├── Vercel KV Database ──→ lib/kv.ts (done, has fallback)
    │
    ├── Upstash Redis ──→ lib/rate-limit.ts (done, has fallback)
    │
    ├── Stripe Account ──→ lib/stripe.ts, webhook, checkout (done)
    │       │
    │       ├── STRIPE_PRICE_ID (create in Dashboard)
    │       └── STRIPE_WEBHOOK_SECRET (from `stripe listen` or Dashboard)
    │
    ├── OpenAI API Key ──→ lib/ai-agents.ts (done, demo fallback exists)
    │
    ├── NextAuth Secret ──→ lib/auth.ts (done)
    │
    ├── Sentry DSN (optional) ──→ observability
    │
    └── Custom Domain (horizons.ai) ──→ Vercel DNS
```

**Build order**: KV → Redis → Stripe → OpenAI → Auth → Domain → Observability

---

## Task Breakdown

### Phase 0: Pre-Deployment (Local Verification) ✅ COMPLETE

| Task | Status | Verification |
|------|--------|--------------|
| Code builds cleanly | ✅ Done | `npm run build` passes |
| All 8 critical bugs fixed | ✅ Done | Code review findings addressed |
| Demo credentials updated everywhere | ✅ Done | `demo@horizons.ai` / `demo123Secure!` |
| TypeScript strict passes | ✅ Done | `npm run build` includes type-check |
| Lint passes | ✅ Done | No ESLint config = Next.js defaults |

---

### Phase 1: Infrastructure Provisioning (Vercel Dashboard)

#### Task 1: Create Vercel KV Database
**Description**: Provision KV database for durable scan/settings/team/integrations storage
**Acceptance Criteria**:
- [ ] Vercel Dashboard → Storage → Create Database → KV
- [ ] Auto-adds `KV_REST_API_URL` + `KV_REST_API_TOKEN` to project env vars (Production + Preview)
- [ ] KV database shows "Connected" status

**Verification**:
- [ ] `npm run build` passes (no KV connection errors during build)
- [ ] Deploy preview → test `/api/analyze` → scan persists → `/api/report/<id>` returns data after cold start

**Files**: `lib/kv.ts` (already has fallback, will use real KV when configured)
**Dependencies**: None
**Scope**: Small (1 file touched, infrastructure only)

---

#### Task 2: Create Upstash Redis Database (Optional but Recommended)
**Description**: Provision Redis for distributed rate limiting
**Acceptance Criteria**:
- [ ] Upstash Console → Create Database → Redis
- [ ] Copy `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`
- [ ] Add to Vercel env vars (Production + Preview)

**Verification**:
- [ ] Deploy preview → run 6 scans in 1 hour from same IP → 6th gets 429 with Pro upgrade message
- [ ] Pro user (isPro: true) gets 50/hr limit

**Files**: `lib/rate-limit.ts` (already has fallback)
**Dependencies**: Task 1 (KV first)
**Scope**: Small (infrastructure only)

---

#### Task 3: Configure Stripe
**Description**: Set up Stripe products, prices, and webhooks
**Acceptance Criteria**:
- [ ] Stripe Dashboard → Products → Create "Precision Report" ($29.00 USD, one-time, mode: payment)
- [ ] Copy `price_...` ID → Add as `STRIPE_PRICE_ID` in Vercel env vars
- [ ] Copy `STRIPE_SECRET_KEY` → Add to Vercel env vars
- [ ] Copy `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` → Add to Vercel env vars (public)
- [ ] `stripe listen --forward-to localhost:3001/api/stripe/webhook` → copy `STRIPE_WEBHOOK_SECRET` → Add to Vercel env vars
- [ ] Stripe Dashboard → Webhooks → Add endpoint `https://your-domain.com/api/stripe/webhook` → select `checkout.session.completed`

**Verification**:
- [ ] Local: `npm run dev` → `stripe listen` → test checkout flow → success redirect → webhook fires → user `isPro: true` in KV
- [ ] Production: Same flow on deployed URL

**Files**: `app/api/stripe/checkout/route.ts`, `app/api/stripe/webhook/route.ts`, `app/checkout/page.tsx`
**Dependencies**: Task 1 (KV for webhook to save `isPro`)
**Scope**: Medium (Stripe Dashboard config + env vars)

---

#### Task 4: Add OpenAI API Key
**Description**: Enable live AI pipeline (without it, all scans = demo mode)
**Acceptance Criteria**:
- [ ] OpenAI Platform → API Keys → Create key → Add as `OPENAI_API_KEY` in Vercel env vars (Production + Preview)

**Verification**:
- [ ] Deploy preview → scan `https://example.com` → response has `demoMode: false` (not `demoMode: true`)
- [ ] Score in 0-100 range (not demo 38-92 band)
- [ ] Persona insights populated from live AI agents

**Files**: `lib/ai-agents.ts`, `app/api/analyze/route.ts`
**Dependencies**: None
**Scope**: Small (env var only)

---

#### Task 5: Add NextAuth Secret
**Description**: Secure JWT sessions
**Acceptance Criteria**:
- [ ] Generate: `openssl rand -base64 32` → Add as `NEXTAUTH_SECRET` in Vercel env vars

**Verification**:
- [ ] Login → close browser → reopen → still authenticated
- [ ] JWT cookie present, httpOnly, secure

**Files**: `lib/auth.ts`
**Dependencies**: None
**Scope**: Small (env var only)

---

### Phase 2: Domain & Production Deploy

#### Task 6: Configure Custom Domain
**Description**: Point `horizons.ai` to Vercel deployment
**Acceptance Criteria**:
- [ ] Vercel Dashboard → Settings → Domains → Add `horizons.ai`
- [ ] DNS records configured (A + CNAME or CNAME only)
- [ ] SSL certificate auto-provisioned
- [ ] `www.horizons.ai` redirects to apex

**Verification**:
- [ ] `https://horizons.ai` loads homepage
- [ ] SSL certificate valid (green lock)
- [ ] `www.horizons.ai` → redirects to `horizons.ai`

**Dependencies**: Tasks 1-5 (all env vars must be set first)
**Scope**: Medium (DNS + Vercel config)

---

#### Task 7: Production Deploy & Smoke Test
**Description**: Push to main → Vercel auto-deploys → verify all critical flows
**Acceptance Criteria**:
- [ ] `git push origin main` → Vercel builds → deploys to production
- [ ] Build logs show no errors
- [ ] Homepage loads at `https://horizons.ai`
- [ ] Scan flow: URL → progress → report (demoMode: false)
- [ ] Free limit: 1 scan per domain enforced
- [ ] Checkout: Stripe redirect → pay $29 (test card) → success → webhook → isPro: true
- [ ] Dashboard: Pro badge, full report access
- [ ] Protected routes: `/settings`, `/team`, `/integrations` → redirect to checkout if free
- [ ] Rate limiting: 6th free scan in 1 hour → 429

**Dependencies**: Tasks 1-6 complete
**Scope**: Large (end-to-end verification)

---

### Phase 3: Observability & Hardening (Post-Launch)

#### Task 8: Add Sentry Error Tracking
**Description**: Catch production errors
**Acceptance Criteria**:
- [ ] Sentry.io → Create project → Next.js
- [ ] Add `SENTRY_DSN` to Vercel env vars
- [ ] `npm i @sentry/nextjs` (if not already)
- [ ] Configure `sentry.client.config.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`

**Verification**:
- [ ] Trigger error in production → appears in Sentry dashboard
- [ ] Source maps uploaded

**Scope**: Medium (new dependency + config files)

---

#### Task 9: Enable Vercel Analytics
**Description**: Built-in privacy-friendly analytics
**Acceptance Criteria**:
- [ ] Vercel Dashboard → Analytics → Enable
- [ ] No code changes needed (already have `@vercel/speed-insights`)

**Verification**:
- [ ] Analytics dashboard shows page views after deploy

**Scope**: Small (Vercel UI only)

---

#### Task 10: Security Headers (CSP, HSTS, etc.)
**Description**: Harden HTTP responses
**Acceptance Criteria**:
- [ ] Add `async headers()` to `next.config.mjs` with:
  - CSP (script-src, style-src, img-src, connect-src for Stripe/OpenAI)
  - HSTS
  - X-Frame-Options: DENY
  - Referrer-Policy: strict-origin-when-cross-origin
  - Permissions-Policy: camera=(), microphone=(), geolocation=()

**Verification**:
- [ ] `curl -I https://horizons.ai` shows headers
- [ ] CSP doesn't break Stripe Checkout or Speed Insights

**Files**: `next.config.mjs`
**Scope**: Small (config only)

---

## Checkpoints

### Checkpoint 1: After Tasks 1-5 (Infrastructure Ready)
- [ ] All env vars set in Vercel (Production + Preview)
- [ ] `npm run build` passes locally
- [ ] Preview deploy works (scan → report with demoMode: false if OpenAI key set)
- [ ] Stripe webhook test fires successfully

### Checkpoint 2: After Task 6 (Domain Live)
- [ ] `https://horizons.ai` loads
- [ ] SSL valid
- [ ] All env vars work on production domain

### Checkpoint 3: After Task 7 (Full Smoke Test)
- [ ] All critical flows work end-to-end
- [ ] No console errors in production
- [ ] Free tier limits enforced
- [ ] Pro upgrade works
- [ ] Rate limiting works

### Checkpoint 4: After Tasks 8-10 (Observability + Hardening)
- [ ] Errors appear in Sentry
- [ ] Analytics collecting
- [ ] Security headers present

---

## Risk Mitigation

| Risk | Impact | Mitigation |
|------|--------|------------|
| KV not provisioned → scans lost | High | In-memory fallback in `lib/kv.ts` keeps demo working |
| Redis not provisioned → no rate limiting | Medium | In-memory fallback in `lib/rate-limit.ts` |
| Stripe webhook fails → Pro not granted | High | Webhook retries (Stripe default); `payment_intent.succeeded` backup handler |
| OpenAI key missing → all demo mode | Medium | Clear UI badge "Demo data"; demo fallback always works |
| Crawler timeout (>30s) | Medium | `Promise.race(crawl, timeout(25000))` → demo fallback |
| Domain DNS propagation delay | Low | Test on Vercel `.vercel.app` URL first |

---

## Out of Scope (V2)

- Team workspaces / multi-seat
- Subscription billing (monthly/annual)
- Custom persona training
- SSO/SAML
- White-label reports
- Mobile app / PWA