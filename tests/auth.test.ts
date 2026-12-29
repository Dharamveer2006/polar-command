import { describe, it, expect, beforeEach } from 'vitest';
import { POST as registerHandler } from '@/app/api/auth/register/route';
import { POST as loginHandler } from '@/app/api/auth/login/route';
import { GET as meHandler } from '@/app/api/auth/me/route';
import { POST as logoutHandler } from '@/app/api/auth/logout/route';
import { resetAuthMemoryStoreForTests } from '@/lib/auth/userStore';
import { SESSION_COOKIE_NAME, verifySessionTokenEdge } from '@/lib/auth/session-edge';
import { extractCookieValue } from '@/lib/auth/session';

describe('Polar Command Auth Security Layer', () => {
  beforeEach(() => {
    resetAuthMemoryStoreForTests();
    delete process.env.VERCEL_ENV;
  });

  it('registers a new user, rejects duplicates, and sets a valid HttpOnly session cookie', async () => {
    const regReq = new Request('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Aarav Kulkarni',
        email: 'aarav.k@ncpor.gov.in',
        password: 'StrongPassword#2026',
        role: 'Station Engineer',
      }),
    });

    const regRes = await registerHandler(regReq);
    expect(regRes.status).toBe(201);
    const regJson = await regRes.json();
    expect(regJson.status).toBe('registered');
    expect(regJson.user.email).toBe('aarav.k@ncpor.gov.in');
    expect(regJson.user.passwordHash).toBeUndefined();

    const setCookie = regRes.headers.get('set-cookie') || '';
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie.toLowerCase()).toContain('httponly');

    const token = extractCookieValue(setCookie, SESSION_COOKIE_NAME);
    const payload = await verifySessionTokenEdge(token);
    expect(payload?.email).toBe('aarav.k@ncpor.gov.in');
    expect(payload?.role).toBe('Station Engineer');

    // Duplicate email rejected with 409
    const dupRes = await registerHandler(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Aarav Clone',
          email: 'aarav.k@ncpor.gov.in',
          password: 'AnotherPassword#2026',
          role: 'Leadership',
        }),
      })
    );
    expect(dupRes.status).toBe(409);
  });

  it('rejects weak passwords and invalid emails during registration', async () => {
    const res = await registerHandler(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Test',
          email: 'not-an-email',
          password: 'short',
          role: 'Station Engineer',
        }),
      })
    );
    expect(res.status).toBe(400);
  });

  it('authenticates seeded demo operator, reads /me session, rejects wrong password, and signs out', async () => {
    const badLogin = await loginHandler(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'rajesh.sharma@ncpor.gov.in',
          password: 'WrongPassword123',
        }),
      })
    );
    expect(badLogin.status).toBe(401);

    const goodLogin = await loginHandler(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'rajesh.sharma@ncpor.gov.in',
          password: 'Polar@2026',
        }),
      })
    );
    expect(goodLogin.status).toBe(200);
    const cookieHeader = goodLogin.headers.get('set-cookie') || '';
    const token = extractCookieValue(cookieHeader, SESSION_COOKIE_NAME);

    const meRes = await meHandler(
      new Request('http://localhost:3000/api/auth/me', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(token!)}` },
      })
    );
    expect(meRes.status).toBe(200);
    const meJson = await meRes.json();
    expect(meJson.authenticated).toBe(true);
    expect(meJson.user.role).toBe('NCPOR Operations');

    const unauthMe = await meHandler(new Request('http://localhost:3000/api/auth/me'));
    expect(unauthMe.status).toBe(401);

    const logoutRes = await logoutHandler();
    expect(logoutRes.status).toBe(200);
    expect((logoutRes.headers.get('set-cookie') || '').toLowerCase()).toContain('max-age=0');
  });

  it('rejects tampered session tokens', async () => {
    const goodLogin = await loginHandler(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'vikram.j@ncpor.gov.in',
          password: 'Polar@2026',
        }),
      })
    );
    const token = extractCookieValue(goodLogin.headers.get('set-cookie'), SESSION_COOKIE_NAME)!;
    const tampered = token.slice(0, -4) + 'AAAA';
    expect(await verifySessionTokenEdge(tampered)).toBeNull();
  });
});
