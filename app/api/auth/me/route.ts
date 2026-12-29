import { NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth/session';
import { getAuthStorageBackend } from '@/lib/auth/userStore';

export async function GET(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      { authenticated: false, user: null, storage: getAuthStorageBackend() },
      { status: 401 }
    );
  }

  return NextResponse.json(
    {
      authenticated: true,
      storage: getAuthStorageBackend(),
      user: {
        id: session.sub,
        name: session.name,
        email: session.email,
        role: session.role,
        lastLogin: new Date().toISOString(),
      },
    },
    { status: 200 }
  );
}
