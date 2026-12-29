import { randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import {
  OAUTH_STATE_COOKIE,
  resolveGoogleRedirectUri,
  resolveOrigin,
  sanitizeNextPath,
} from '@/lib/auth/oauth';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const nextPath = sanitizeNextPath(url.searchParams.get('next'));
  const origin = resolveOrigin(request);

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    const fallbackUrl = new URL('/login', origin);
    fallbackUrl.searchParams.set('error', 'google_not_configured');
    if (nextPath !== '/dashboard') fallbackUrl.searchParams.set('next', nextPath);
    return NextResponse.redirect(fallbackUrl);
  }

  const state = randomBytes(24).toString('hex');
  const redirectUri = resolveGoogleRedirectUri(request);

  const googleUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  googleUrl.searchParams.set('client_id', clientId);
  googleUrl.searchParams.set('redirect_uri', redirectUri);
  googleUrl.searchParams.set('response_type', 'code');
  googleUrl.searchParams.set('scope', 'openid email profile');
  googleUrl.searchParams.set('access_type', 'online');
  googleUrl.searchParams.set('prompt', 'select_account');
  googleUrl.searchParams.set('state', state);

  const cookiePayload = JSON.stringify({ state, next: nextPath });
  const isSecure = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

  const response = NextResponse.redirect(googleUrl);
  response.cookies.set({
    name: OAUTH_STATE_COOKIE,
    value: Buffer.from(cookiePayload, 'utf8').toString('base64url'),
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: '/',
    maxAge: 60 * 10, // 10 minutes
  });
  return response;
}
