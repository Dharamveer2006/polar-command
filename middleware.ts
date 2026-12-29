import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, verifySessionTokenEdge } from '@/lib/auth/session-edge';

const PROTECTED_PREFIXES = [
  '/dashboard',
  '/nav',
  '/digital-twin',
  '/environment',
  '/energy',
  '/infrastructure',
  '/logistics',
  '/simulator',
  '/alerts',
  '/reports',
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    prefix => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!isProtectedPath(pathname)) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionTokenEdge(token);

  if (!session) {
    const loginUrl = new URL('/login', request.url);
    const nextPath = `${pathname}${search || ''}`;
    if (nextPath && nextPath !== '/dashboard') {
      loginUrl.searchParams.set('next', nextPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/nav/:path*',
    '/digital-twin/:path*',
    '/environment/:path*',
    '/energy/:path*',
    '/infrastructure/:path*',
    '/logistics/:path*',
    '/simulator/:path*',
    '/alerts/:path*',
    '/reports/:path*',
  ],
};
