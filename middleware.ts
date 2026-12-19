// middleware.ts — Auth protection for authed routes
// Uses NextAuth.js v5 (beta) middleware with proper session handling

import { auth } from '@/lib/auth';
import { NextResponse } from 'next/server';

export default auth((req) => {
  const session = req.auth;
  const path = req.nextUrl.pathname;

  // Protect Pro-only routes
  const proRoutes = ['/settings', '/team', '/integrations', '/persona-insights', '/persona-comparison'];
  const isProRoute = proRoutes.some(r => path.startsWith(r));

  // Check if user has Pro access (from session user)
  const isPro = session?.user?.isPro === true;

  if (isProRoute && !isPro && !path.startsWith('/checkout')) {
    // Redirect to checkout for Pro features (except checkout itself)
    const url = new URL('/checkout', req.url);
    url.searchParams.set('redirect', path);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
});

// Public routes that don't require auth
const publicRoutes = ['/', '/about', '/pricing', '/faq', '/legal', '/login', '/register', '/progress', '/report'];

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     * - api/auth (NextAuth endpoints)
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.png$|api/auth).*)',
  ],
};