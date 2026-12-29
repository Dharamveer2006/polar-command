// Node.js session signing and HttpOnly cookie helpers.
import { createHmac } from 'crypto';
import { NextResponse } from 'next/server';
import { User } from '@/types';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  SessionPayload,
  getSessionSecret,
  verifySessionTokenEdge,
} from './session-edge';

export { SESSION_COOKIE_NAME, SESSION_TTL_SECONDS, type SessionPayload };

export function signSessionToken(user: Pick<User, 'id' | 'name' | 'email' | 'role'>): string | null {
  const secret = getSessionSecret();
  if (!secret) return null;

  const payload: SessionPayload = {
    sub: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = createHmac('sha256', secret).update(encodedPayload).digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function extractCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const segments = cookieHeader.split(';');
  for (const segment of segments) {
    const idx = segment.indexOf('=');
    if (idx <= 0) continue;
    const key = segment.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(segment.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function getSessionFromRequest(request: Request): Promise<SessionPayload | null> {
  const token = extractCookieValue(request.headers.get('cookie'), SESSION_COOKIE_NAME);
  return verifySessionTokenEdge(token);
}

export function attachSessionCookie(response: NextResponse, token: string): void {
  const isSecure = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  const isSecure = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  });
}
