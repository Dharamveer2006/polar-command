import { NextResponse } from 'next/server';
import { UserRole } from '@/types';
import { registerUser } from '@/lib/auth/userStore';
import { attachSessionCookie, signSessionToken } from '@/lib/auth/session';

const ALLOWED_ROLES: UserRole[] = [
  'NCPOR Operations',
  'Station Engineer',
  'Logistics Officer',
  'Leadership',
];

export async function POST(request: Request) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const name = typeof body?.name === 'string' ? body.name : '';
  const email = typeof body?.email === 'string' ? body.email : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const role: UserRole = ALLOWED_ROLES.includes(body?.role) ? body.role : 'Station Engineer';

  const result = await registerUser({ name, email, password, role });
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
      status: 'registered',
      user: result.user,
      storage: result.storage,
    },
    { status: 201 }
  );
  attachSessionCookie(response, token);
  return response;
}
