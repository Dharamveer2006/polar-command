import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import {
  attachSessionCookie,
  extractCookieValue,
  signSessionToken,
} from '@/lib/auth/session';
import {
  OAUTH_STATE_COOKIE,
  resolveGoogleRedirectUri,
  resolveOrigin,
  sanitizeNextPath,
} from '@/lib/auth/oauth';
import { upsertOAuthUser } from '@/lib/auth/userStore';

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function clearOAuthStateCookie(response: NextResponse) {
  const isSecure = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  response.cookies.set({
    name: OAUTH_STATE_COOKIE,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: '/',
    maxAge: 0,
  });
}

function redirectWithError(origin: string, code: string): NextResponse {
  const errUrl = new URL('/login', origin);
  errUrl.searchParams.set('error', code);
  const response = NextResponse.redirect(errUrl);
  clearOAuthStateCookie(response);
  return response;
}

export async function GET(request: Request) {
  const origin = resolveOrigin(request);
  const url = new URL(request.url);

  const oauthError = url.searchParams.get('error');
  if (oauthError) {
    return redirectWithError(origin, oauthError === 'access_denied' ? 'google_cancelled' : 'google_auth_failed');
  }

  const code = url.searchParams.get('code');
  const returnedState = url.searchParams.get('state');
  const rawStateCookie = extractCookieValue(request.headers.get('cookie'), OAUTH_STATE_COOKIE);

  if (!code || !returnedState || !rawStateCookie) {
    return redirectWithError(origin, 'google_invalid_state');
  }

  let storedState = '';
  let nextPath = '/dashboard';
  try {
    const parsed = JSON.parse(Buffer.from(rawStateCookie, 'base64url').toString('utf8'));
    storedState = typeof parsed?.state === 'string' ? parsed.state : '';
    nextPath = sanitizeNextPath(typeof parsed?.next === 'string' ? parsed.next : null);
  } catch {
    return redirectWithError(origin, 'google_invalid_state');
  }

  if (!storedState || !safeEquals(returnedState, storedState)) {
    return redirectWithError(origin, 'google_invalid_state');
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return redirectWithError(origin, 'google_not_configured');
  }

  const redirectUri = resolveGoogleRedirectUri(request);

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      return redirectWithError(origin, 'google_token_failed');
    }

    const tokenData = await tokenRes.json();
    const accessToken = tokenData?.access_token;
    if (typeof accessToken !== 'string' || !accessToken) {
      return redirectWithError(origin, 'google_token_failed');
    }

    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!profileRes.ok) {
      return redirectWithError(origin, 'google_profile_failed');
    }

    const profile = await profileRes.json();
    const email = typeof profile?.email === 'string' ? profile.email : '';
    const emailVerified = profile?.email_verified === true;
    const name = typeof profile?.name === 'string' ? profile.name : email.split('@')[0];

    if (!email || !emailVerified) {
      return redirectWithError(origin, 'google_email_unverified');
    }

    const result = await upsertOAuthUser({
      name,
      email,
      provider: 'google',
      defaultRole: 'Station Engineer',
    });

    const sessionToken = signSessionToken(result.user);
    if (!sessionToken) {
      return redirectWithError(origin, 'auth_secret_missing');
    }

    const targetUrl = new URL(nextPath, origin);
    const response = NextResponse.redirect(targetUrl);
    clearOAuthStateCookie(response);
    attachSessionCookie(response, sessionToken);
    return response;
  } catch {
    return redirectWithError(origin, 'google_auth_failed');
  }
}
