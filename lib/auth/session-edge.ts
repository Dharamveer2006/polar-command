// Edge-runtime-safe session verification helpers (Web Crypto API only, zero Node imports).
import { UserRole } from '@/types';

export const SESSION_COOKIE_NAME = 'polar_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionPayload {
  sub: string;
  name: string;
  email: string;
  role: UserRole;
  exp: number; // unix epoch seconds
}

export function getSessionSecret(): string | null {
  const configured = process.env.AUTH_SESSION_SECRET?.trim();
  if (configured) return configured;
  if (process.env.VERCEL_ENV === 'production') {
    return null; // Fail closed in production when AUTH_SESSION_SECRET is missing
  }
  return 'polar-command-local-dev-secret-change-me';
}

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Verifies an HMAC-SHA256 signed session token in Edge Middleware or Node runtimes.
 */
export async function verifySessionTokenEdge(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token || typeof token !== 'string') return null;

  const secret = getSessionSecret();
  if (!secret) return null;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;

  const encodedPayload = token.slice(0, dotIdx);
  const encodedSig = token.slice(dotIdx + 1);

  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(encodedPayload));
    const expectedSig = uint8ArrayToBase64Url(new Uint8Array(sigBuffer));

    if (!constantTimeEqual(encodedSig, expectedSig)) return null;

    const payloadBytes = base64UrlToUint8Array(encodedPayload);
    const payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as SessionPayload;

    if (!payload?.sub || !payload?.email || !payload?.role || typeof payload?.exp !== 'number') {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.exp <= nowSec) return null;

    return payload;
  } catch {
    return null;
  }
}
