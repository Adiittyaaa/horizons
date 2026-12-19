# Spec: Horizons AI — Production-Ready Behavioral Intelligence Platform

## Objective

Transform Horizons AI from a polished demo with mock infrastructure into a **fully functional, production-ready SaaS** that can:
- Run live AI-powered behavioral audits on real websites
- Accept real Stripe payments ($29 one-time Precision Reports)
- Persist user data, scans, and settings durably across serverless cold starts
- Authenticate users securely with email/password + demo shortcut
- Scale to production traffic with rate limiting and observability

**User**: Marketers, CRO specialists, SaaS founders, agencies who need to understand *why* visitors don't convert
**Success**: User enters URL → gets live AI audit (not demo) → can purchase Precision Report → receives actionable insights → returns for more scans

---

## Tech Stack

- **Framework**: Next.js 14 (App Router) · React 18 · TypeScript (strict)
- **Styling**: Tailwind CSS 3.4 (Material Design 3 tokens) · `@tailwindcss/forms` · `@tailwindcss/container-queries`
- **Auth**: NextAuth v5 (beta) · Credentials provider · bcryptjs · JWT sessions
- **Database**: Vercel KV (primary) · in-memory fallback (local dev)
- **Rate Limiting**: Upstash Redis (primary) · in-memory fallback (local dev)
- **Payments**: Stripe (Checkout Sessions + Webhooks)
- **AI**: OpenAI `gpt-4o-mini` · 3 parallel agents (analyze, trust, conversion)
- **Crawler**: `puppeteer-core` + `@sparticuz/chromium` (serverless)
- **Analytics**: `@vercel/speed-insights` · Vercel Analytics
- **Monitoring**: Sentry (error tracking) · structured logs

---

## Commands

```bash
# Development
npm run dev                    # Next.js dev server on port 3001

# Build & Deploy
npm run build                  # Production build (must pass)
npm run lint                   # ESLint (no config = uses Next.js defaults)

# Database (Vercel KV - managed)
# No local commands needed; KV auto-provisioned in Vercel

# Stripe
stripe listen --forward-to localhost:3001/api/stripe/webhook  # Local webhook testing

# Testing (to be added)
npm test                       # Unit + integration (Vitest)
npm run test:e2e               # E2E (Playwright)
```

---

## Project Structure

```
app/
  page.tsx                      # Marketing homepage (hero, scan form, features, pricing, FAQ)
  layout.tsx                    # Root layout (fonts, providers, SpeedInsights)
  globals.css                   # Tailwind + custom animations
  api/
    analyze/route.ts            # POST: URL → crawl → AI agents → score → save → return {id, report}
    report/[id]/route.ts        # GET: Fetch persisted report by ID
    auth/[...nextauth]/route.ts # NextAuth.js handlers
    stripe/
      checkout/route.ts         # POST: Create Stripe Checkout Session
      webhook/route.ts          # POST: Handle checkout.session.completed (verify paid → upgrade)
    settings/route.ts           # GET/POST: User settings (name, company, API key, webhooks)
    team/invite/route.ts        # GET/POST/DELETE: Team member management
    integrations/route.ts       # GET/POST: Integration toggles, API keys, webhook tests
  login/page.tsx                # Sign in (credentials + demo shortcut)
  register/page.tsx             # Sign up (credentials + demo shortcut)
  checkout/page.tsx             # Stripe redirect + success handling
  progress/page.tsx             # Scan animation + API polling → redirect to report
  report/[id]/page.tsx          # Report view (sessionStorage → API fallback)
  dashboard/page.tsx            # Authenticated: scan history, live swarm, metrics
  settings/page.tsx             # Profile, API keys, webhooks
  persona-insights/             # 4 persona deep-dives
  upgrade/page.tsx              # Redirects to /checkout (legacy)
  about/pricing/faq/legal/...   # Marketing pages

components/
  Navbar.tsx                    # Auth-aware, responsive
  Sidebar.tsx                   # App navigation (authed pages)
  Footer.tsx                    # Links, newsletter, trust badges
  Providers.tsx                 # SessionProvider + AuthProvider
  HeroScanForm.tsx              # Homepage scan form (client)
  Features.tsx                  # Feature grid
  Testimonials.tsx              # Social proof
  ToolDemo.tsx                  # Animated browser mockup
  ui/
    Button.tsx                  # Primary/secondary, link support
    Card.tsx                    # Rounded containers
    ProgressRing.tsx            # Circular progress indicator

lib/
  auth.ts                       # NextAuth config (credentials, callbacks, secret)
  AuthContext.tsx               # Client auth hooks (useSession, signIn, signOut)
  kv.ts                         # Vercel KV + in-memory fallback (scans, settings, team, integrations)
  rate-limit.ts                 # Upstash Redis + in-memory fallback (sliding window)
  crawler.ts                    # Puppeteer crawl (loadTime, SSL, broken links, DOM)
  ai-agents.ts                  # 3 OpenAI agents (persona analysis, trust issues, conversion leaks)
  scoring.ts                    # Deterministic Horizons Score + revenue impact
  demo-data.ts                  # Deterministic fallback reports (demoMode: true)
  constants.ts                  # PERSONAS, SCORE_PENALTIES, PERFORMANCE_THRESHOLDS
  stripe.ts                     # Stripe helper (singleton)
  middleware.ts                 # Auth + Pro-gate for protected routes

types/
  index.ts                      # ScanRequest, CrawlData, Issue, PersonaInsight, ScanReport
  next-auth.d.ts                # Module augmentation (isPro, company)

data/                           # Seed JSON (committed, runtime-mutable)
  settings.json, team.json, integrations.json

public/                         # Static assets

.spec/                          # This spec lives here
```

---

## Code Style

**TypeScript**: Strict mode, `@/*` → repo root, no `any` in new code

```tsx
// Component pattern (client)
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function MyComponent() {
  const router = useRouter();
  const [state, setState] = useState<Type>(initial);
  // ...
}
```

**API Routes**: Always export `dynamic = 'force-dynamic'`, `runtime = 'nodejs'`, `revalidate = 0`

```ts
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const revalidate = 0;

export async function POST(request: Request) { /* ... */ }
```

**Tailwind**: Use design tokens from `tailwind.config.ts` — no arbitrary values

```tsx
// Good
<div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-6">

// Avoid
<div className="bg-white border border-gray-300 rounded-xl p-6">
```

**Naming**: kebab-case files, PascalCase components, camelCase functions/variables

---

## Testing Strategy

| Level | Framework | Location | Coverage Target |
|-------|-----------|----------|-----------------|
| Unit | Vitest | `tests/unit/` | 80% on `lib/*` (scoring, constants, kv, rate-limit) |
| Integration | Vitest | `tests/integration/` | API routes, auth flow, KV operations |
| E2E | Playwright | `e2e/` | Critical paths: scan → report → checkout → dashboard |
| Visual | Playwright | `e2e/visual/` | Homepage, report, dashboard (screenshot diffs) |

**Run**: `npm test` (unit+integration) · `npm run test:e2e` (Playwright)

---

## Boundaries

### Always
- Run `npm run build` before commit (must pass)
- Use design tokens from `tailwind.config.ts`
- Validate all API inputs (Zod or manual)
- Keep `demoMode` fallback intact (product never hard-fails a scan)
- Import `PERSONAS` from `lib/constants.ts` (single source of truth)

### Ask First
- Database schema changes (KV key structure)
- Adding new dependencies
- Changing `middleware.ts` matcher or auth logic
- Modifying Stripe webhook events

### Never
- Commit secrets (`.env*`, `data/*.json` with real keys)
- Remove `demoMode` fallback
- Hardcode persona data in new components
- Edit `next-env.d.ts` (auto-generated)
- Delete failing tests — fix them instead

---

## Success Criteria

### Core Flow (must work end-to-end)
1. **Homepage scan**: Enter valid URL → redirects to `/progress?url=` → animation runs → POST `/api/analyze` → returns `{id, report}` with `demoMode: false` → sessionStorage → redirect to `/report/<id>` → report displays score, leaks, persona insights
2. **Free tier limit**: 1 scan per domain → second scan shows "already scanned" or requires upgrade
3. **Precision Report purchase**: Click upgrade → redirect to Stripe Checkout → pay $29 → webhook fires → user `isPro: true` in KV → dashboard shows Pro badge → report unlocks full leaks + code inspector + revenue forecast
3. **Auth persistence**: Login → close browser → reopen → still logged in (JWT in cookie)
4. **Pro features gated**: `/settings`, `/team`, `/integrations`, `/persona-insights/*`, `/persona-comparison` redirect to `/checkout` if `!isPro`
5. **Rate limiting**: Free = 5/hr, Pro = 50/hr via Upstash (or in-memory fallback)

### Infrastructure
- [ ] Vercel KV database created and connected (auto-adds env vars)
- [ ] All env vars set in Vercel (Production + Preview)
- [ ] Stripe webhook registered in Dashboard → `https://domain.com/api/stripe/webhook`
- [ ] Custom domain configured (`horizons.ai`)
- [ ] Sentry DSN added (error tracking)
- [ ] Vercel Analytics enabled

### Quality Gates
- [ ] `npm run build` passes (0 TypeScript errors)
- [ ] `npm run lint` passes
- [ ] Unit tests ≥ 80% on `lib/`
- [ ] E2E: scan → report → checkout → dashboard passes
- [ ] No console errors in production browser

---

## Out of Scope (Deferred to V2)

| Item | Reason |
|------|--------|
| Team workspaces (multi-seat) | Single-user Pro validates demand first |
| Subscription billing (monthly/annual) | One-time $29 simpler; Stripe Billing adds complexity |
| Custom persona training | Requires fine-tuning pipeline; deferred |
| On-premise deployment | Enterprise only; not MVP |
| SSO/SAML auth | Enterprise only |
| White-label reports | Agency feature; post-PMF |
| Mobile app | Web-first; PWA later |
| A/B test integration | Requires event pipeline; post-launch |

---

## Open Questions

1. **Free tier enforcement**: Track by domain (KV) or by user email? Domain allows anonymous scans; email requires auth first. → *Current: domain-based (1 scan per domain)*
2. **Scan timeout**: Crawl + 3 AI agents can exceed 30s on Hobby. → *Add `Promise.race(crawl, timeout(25000))`*
3. **Report sharing**: `sessionStorage` only works same-session. Shared links hit KV. → *Current: KV fallback works; demoMode reports may differ*
4. **Stripe test mode**: Use `price_...` from test mode for local dev? → *Yes, separate test/prod price IDs in env*
5. **Crawler block handling**: Some sites block headless Chrome. → *Catch → demo fallback; log for monitoring*