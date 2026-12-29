import { NextResponse } from 'next/server';
import { authenticateUser } from '@/lib/auth/userStore';
import { attachSessionCookie, signSessionToken } from '@/lib/auth/session';

export async function POST(request: Request) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const email = typeof body?.email === 'string' ? body.email : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  const result = await authenticateUser(email, password);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.statusCode });
  }

  const token = signSessionToken(result.user);
  if (!token) {
    return NextResponse.json(
      { error: 'AUTH_SESSION_SECRET is not configured on the server. Set it in Vercel Project Environment Variables.' },
      { status: 503 }
    );
  }

  const response = NextResponse.json(
    {
      status: 'authenticated',
      user: result.user,
      storage: result.storage,
    },
    { status: 200 }
  );
  attachSessionCookie(response, token);
  return response;
}
