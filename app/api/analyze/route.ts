// app/api/analyze/route.ts
import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const revalidate = 0;
import { nanoid } from 'nanoid';
import { crawlWebsite } from '@/lib/crawler';
import { analyzeWithPersonas, detectTrustIssues, detectConversionLeaks } from '@/lib/ai-agents';
import { calculateHorizonsScore, estimateRevenueImpact } from '@/lib/scoring';
import { saveScan } from '@/lib/kv';
import { generateDemoReport } from '@/lib/demo-data';
import { checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import type { Issue, ScanReport } from '@/types';

export async function POST(request: Request) {
  // Durable rate limiting via Upstash Redis
  const ip = getClientIdentifier(request);

  // Check if user is Pro by looking up email in request body
  let isPro = false;
  let bodyForRateLimit: any;
  try {
    const clonedRequest = request.clone();
    bodyForRateLimit = await clonedRequest.json();
    if (bodyForRateLimit?.email) {
      const { getSettings } = await import('@/lib/kv');
      const settings = await getSettings(bodyForRateLimit.email);
      isPro = settings.isPro === true;
    }
  } catch {
    // If we can't parse body or get settings, default to free tier
  }

  const rateLimit = await checkRateLimit(ip, isPro);

  if (!rateLimit.success) {
    return NextResponse.json({
      error: 'Rate limit exceeded. Please upgrade to Pro for higher limits.',
      retryAfter: rateLimit.retryAfter,
    }, {
      status: 429,
      headers: {
        'Retry-After': String(Math.ceil((rateLimit.retryAfter || 0) / 1000)),
        'X-RateLimit-Limit': String(rateLimit.limit),
        'X-RateLimit-Remaining': String(rateLimit.remaining),
        'X-RateLimit-Reset': String(rateLimit.reset),
      }
    });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  let { url } = body;
  if (typeof url !== 'string' || url.trim() === '') {
    return NextResponse.json({ error: 'URL missing' }, { status: 400 });
  }
  url = url.trim();

  // Normalize URL (add https if missing)
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }
  // Validate URL format
  try {
    new URL(url);
  } catch {
    return NextResponse.json({ error: 'Invalid URL format' }, { status: 400 });
  }

  // Run the live pipeline when an OpenAI key is configured; otherwise (or on any
  // failure — e.g. Chromium can't launch in this environment) fall back to a
  // deterministic demo report so the product is always demonstrable end-to-end.
  let report: ScanReport;
  const hasKey = !!process.env.OPENAI_API_KEY;

  try {
    if (!hasKey) throw new Error('OPENAI_API_KEY not set — using demo mode');

    const crawlData = await crawlWebsite(url);

    // Performance issues derived from crawl metrics.
    const performanceIssues: Issue[] = [];
    if (crawlData.loadTime > 2000) {
      performanceIssues.push({
        id: 'perf-1',
        category: 'performance',
        severity: crawlData.loadTime > 3000 ? 'high' : 'medium',
        title: 'Slow page load time',
        description: `Page loads in ${(crawlData.loadTime / 1000).toFixed(1)}s`,
        impact: 'High bounce rates for slow pages',
        fix: 'Optimize assets, enable caching, use a CDN',
      });
    }
    if (!crawlData.hasSSL) {
      performanceIssues.push({
        id: 'perf-2',
        category: 'performance',
        severity: 'high',
        title: 'No SSL certificate',
        description: 'Site is served over HTTP',
        impact: 'Browsers show "Not Secure" warnings',
        fix: 'Install an SSL certificate (e.g., Let\'s Encrypt)',
      });
    }
    if (crawlData.hasBrokenLinks) {
      performanceIssues.push({
        id: 'perf-3',
        category: 'performance',
        severity: 'medium',
        title: `${crawlData.brokenLinksCount} broken links detected`,
        description: 'Broken links harm credibility',
        impact: 'Visitors encounter 404 errors',
        fix: 'Run a link checker and fix/remove broken URLs',
      });
    }

    // AI analysis (run in parallel).
    const [personaInsights, trustIssues, conversionIssues] = await Promise.all([
      analyzeWithPersonas(crawlData),
      detectTrustIssues(crawlData),
      detectConversionLeaks(crawlData),
    ]);

    const allIssues = [...performanceIssues, ...trustIssues, ...conversionIssues];
    const score = calculateHorizonsScore(crawlData, allIssues);

    report = {
      id: nanoid(10),
      url: crawlData.url,
      score,
      createdAt: new Date().toISOString(),
      issues: allIssues,
      personaInsights,
      revenueImpact: estimateRevenueImpact(score),
      isPaid: false,
      demoMode: false,
    };
  } catch (err) {
    console.warn('[Analyze] Live pipeline unavailable, using demo report:', (err as Error)?.message);
    report = generateDemoReport(url);
  }

  // Persist best-effort. Vercel KV is durable across invocations.
  try {
    await saveScan(report);
  } catch (e) {
    console.warn('[Analyze] saveScan failed (non-fatal):', (e as Error)?.message);
  }

  return NextResponse.json({ id: report.id, report });
}
