// lib/rate-limit.ts — Rate limiting with Upstash Redis + in-memory fallback
// Provides durable, distributed rate limiting for serverless functions

import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

// In-memory fallback for when Upstash Redis is not configured
const memoryRateLimitStore = new Map<string, { count: number; resetAt: number }>();

function isRedisConfigured(): boolean {
  return !!(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

// Initialize Upstash Redis only if configured
let redis: Redis | null = null;
if (isRedisConfigured()) {
  redis = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL!,
    token: process.env.UPSTASH_REDIS_REST_TOKEN!,
  });
}

// Rate limiters for different tiers (only created if Redis configured)
let freeTierLimiter: Ratelimit | null = null;
let proTierLimiter: Ratelimit | null = null;
let apiLimiter: Ratelimit | null = null;

if (redis) {
  freeTierLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(5, '1 h'), // 5 requests per hour for free users
    analytics: true,
    prefix: 'ratelimit:free',
  });

  proTierLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(50, '1 h'), // 50 requests per hour for Pro users
    analytics: true,
    prefix: 'ratelimit:pro',
  });

  apiLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(100, '1 h'), // General API limit
    analytics: true,
    prefix: 'ratelimit:api',
  });
}

export type RateLimitResult = {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
  retryAfter?: number;
};

// In-memory rate limiting fallback
async function checkRateLimitMemory(
  identifier: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  const now = Date.now();
  const key = `ratelimit:${identifier}`;
  const entry = memoryRateLimitStore.get(key);

  if (!entry || now > entry.resetAt) {
    // New window
    memoryRateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return {
      success: true,
      limit,
      remaining: limit - 1,
      reset: now + windowMs,
    };
  }

  if (entry.count >= limit) {
    return {
      success: false,
      limit,
      remaining: 0,
      reset: entry.resetAt,
      retryAfter: entry.resetAt - now,
    };
  }

  entry.count++;
  return {
    success: true,
    limit,
    remaining: limit - entry.count,
    reset: entry.resetAt,
  };
}

export async function checkRateLimit(
  identifier: string,
  isPro: boolean = false
): Promise<RateLimitResult> {
  // Use Upstash if configured, otherwise fall back to in-memory
  if (isRedisConfigured() && freeTierLimiter && proTierLimiter) {
    const limiter = isPro ? proTierLimiter : freeTierLimiter;
    const result = await limiter.limit(identifier);
    const retryAfter = result.reset > Date.now() ? result.reset - Date.now() : undefined;
    return {
      success: result.success,
      limit: result.limit,
      remaining: result.remaining,
      reset: result.reset,
      retryAfter,
    };
  }

  // In-memory fallback: 5/hr free, 50/hr pro
  const limit = isPro ? 50 : 5;
  const windowMs = 60 * 60 * 1000; // 1 hour
  return checkRateLimitMemory(identifier, limit, windowMs);
}

// Helper to get client identifier from request
export function getClientIdentifier(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const ip = forwarded ? forwarded.split(',')[0].trim() : 'anonymous';
  return ip;
}