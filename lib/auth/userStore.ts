// SIH26060 Polar Command - User Account Store
// Uses Upstash Redis when UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
// (or KV_REST_API_URL + KV_REST_API_TOKEN) are configured; falls back to an
// in-memory store seeded with DEMO_USERS for local dev, tests, and first deploys.

import { Redis } from '@upstash/redis';
import { User, UserRole } from '@/types';
import { DEMO_USERS } from '@/mocks/stationData';
import { hashPassword, verifyPassword } from './password';

export type UserStorageBackend = 'upstash-redis' | 'memory';

export interface StoredUserRecord extends User {
  passwordHash: string;
  createdAt: string;
  isDemo?: boolean;
}

// Default password for the 4 seeded NCPOR demo accounts (documented on the /login screen).
export const DEMO_DEFAULT_PASSWORD = process.env.DEMO_USER_PASSWORD || 'Polar@2026';

const REDIS_USER_PREFIX = 'polar:auth:user:';
const REDIS_USER_INDEX = 'polar:auth:emails';

const globalForAuthStore = globalThis as unknown as {
  __polarUsersMemory?: Map<string, StoredUserRecord>;
  __polarUsersSeeded?: boolean;
};

let cachedRedis: Redis | null | undefined = undefined;

function getRedisClient(): Redis | null {
  if (cachedRedis !== undefined) return cachedRedis;

  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

  if (!url || !token) {
    cachedRedis = null;
    return null;
  }

  cachedRedis = new Redis({ url, token });
  return cachedRedis;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function parseJson<T>(value: unknown): T | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }
  return value as T;
}

async function ensureMemorySeeded(): Promise<Map<string, StoredUserRecord>> {
  if (!globalForAuthStore.__polarUsersMemory) {
    globalForAuthStore.__polarUsersMemory = new Map<string, StoredUserRecord>();
  }
  if (!globalForAuthStore.__polarUsersSeeded) {
    const demoHash = await hashPassword(DEMO_DEFAULT_PASSWORD);
    for (const demo of DEMO_USERS) {
      const email = normalizeEmail(demo.email);
      if (!globalForAuthStore.__polarUsersMemory.has(email)) {
        globalForAuthStore.__polarUsersMemory.set(email, {
          ...demo,
          email,
          passwordHash: demoHash,
          createdAt: demo.lastLogin,
          isDemo: true,
        });
      }
    }
    globalForAuthStore.__polarUsersSeeded = true;
  }
  return globalForAuthStore.__polarUsersMemory;
}

export function sanitizeUser(record: StoredUserRecord): User {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    role: record.role,
    lastLogin: record.lastLogin,
  };
}

export function getAuthStorageBackend(): UserStorageBackend {
  return getRedisClient() ? 'upstash-redis' : 'memory';
}

export async function findUserByEmail(rawEmail: string): Promise<StoredUserRecord | null> {
  const email = normalizeEmail(rawEmail);
  if (!email) return null;

  const redis = getRedisClient();
  if (redis) {
    const found = parseJson<StoredUserRecord>(await redis.get(`${REDIS_USER_PREFIX}${email}`));
    if (found) return found;

    // Allow seeded DEMO_USERS to work seamlessly on a fresh Redis instance
    const demo = DEMO_USERS.find(u => normalizeEmail(u.email) === email);
    if (demo) {
      const passwordHash = await hashPassword(DEMO_DEFAULT_PASSWORD);
      const record: StoredUserRecord = {
        ...demo,
        email,
        passwordHash,
        createdAt: demo.lastLogin,
        isDemo: true,
      };
      await redis.set(`${REDIS_USER_PREFIX}${email}`, JSON.stringify(record));
      await redis.sadd(REDIS_USER_INDEX, email);
      return record;
    }
    return null;
  }

  const mem = await ensureMemorySeeded();
  return mem.get(email) || null;
}

export async function registerUser(params: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<{ ok: true; user: User; storage: UserStorageBackend } | { ok: false; error: string; statusCode: number }> {
  const email = normalizeEmail(params.email);
  const name = params.name.trim();

  if (!name || name.length < 2) {
    return { ok: false, error: 'Full name must be at least 2 characters.', statusCode: 400 };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.', statusCode: 400 };
  }
  if (!params.password || params.password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.', statusCode: 400 };
  }

  const existing = await findUserByEmail(email);
  if (existing) {
    return { ok: false, error: 'An account with this email already exists.', statusCode: 409 };
  }

  const now = new Date().toISOString();
  const record: StoredUserRecord = {
    id: `user-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    email,
    role: params.role,
    lastLogin: now,
    createdAt: now,
    passwordHash: await hashPassword(params.password),
  };

  const redis = getRedisClient();
  if (redis) {
    await redis.set(`${REDIS_USER_PREFIX}${email}`, JSON.stringify(record));
    await redis.sadd(REDIS_USER_INDEX, email);
    return { ok: true, user: sanitizeUser(record), storage: 'upstash-redis' };
  }

  const mem = await ensureMemorySeeded();
  mem.set(email, record);
  return { ok: true, user: sanitizeUser(record), storage: 'memory' };
}

export async function authenticateUser(
  rawEmail: string,
  password: string
): Promise<{ ok: true; user: User; storage: UserStorageBackend } | { ok: false; error: string; statusCode: number }> {
  const email = normalizeEmail(rawEmail);
  if (!email || !password) {
    return { ok: false, error: 'Email and password are required.', statusCode: 400 };
  }

  const record = await findUserByEmail(email);
  if (!record) {
    return { ok: false, error: 'Invalid email or password.', statusCode: 401 };
  }

  const valid = await verifyPassword(password, record.passwordHash);
  if (!valid) {
    return { ok: false, error: 'Invalid email or password.', statusCode: 401 };
  }

  const updated: StoredUserRecord = { ...record, lastLogin: new Date().toISOString() };
  const redis = getRedisClient();
  if (redis) {
    await redis.set(`${REDIS_USER_PREFIX}${email}`, JSON.stringify(updated));
    return { ok: true, user: sanitizeUser(updated), storage: 'upstash-redis' };
  }

  const mem = await ensureMemorySeeded();
  mem.set(email, updated);
  return { ok: true, user: sanitizeUser(updated), storage: 'memory' };
}

export async function upsertOAuthUser(params: {
  name: string;
  email: string;
  provider: 'google';
  defaultRole?: UserRole;
}): Promise<{ ok: true; user: User; storage: UserStorageBackend; isNew: boolean }> {
  const email = normalizeEmail(params.email);
  const now = new Date().toISOString();
  const existing = await findUserByEmail(email);
  const redis = getRedisClient();

  if (existing) {
    const updated: StoredUserRecord = {
      ...existing,
      name: existing.name || params.name.trim() || email.split('@')[0],
      lastLogin: now,
    };
    if (redis) {
      await redis.set(`${REDIS_USER_PREFIX}${email}`, JSON.stringify(updated));
      return { ok: true, user: sanitizeUser(updated), storage: 'upstash-redis', isNew: false };
    }
    const mem = await ensureMemorySeeded();
    mem.set(email, updated);
    return { ok: true, user: sanitizeUser(updated), storage: 'memory', isNew: false };
  }

  // OAuth-only accounts receive an unusable random password hash so email/password login cannot hijack them
  const randomSecret = `${Date.now()}-${Math.random().toString(36).slice(2)}-${params.provider}`;
  const record: StoredUserRecord = {
    id: `user-${params.provider}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: params.name.trim() || email.split('@')[0],
    email,
    role: params.defaultRole || 'Station Engineer',
    lastLogin: now,
    createdAt: now,
    passwordHash: await hashPassword(randomSecret),
  };

  if (redis) {
    await redis.set(`${REDIS_USER_PREFIX}${email}`, JSON.stringify(record));
    await redis.sadd(REDIS_USER_INDEX, email);
    return { ok: true, user: sanitizeUser(record), storage: 'upstash-redis', isNew: true };
  }

  const mem = await ensureMemorySeeded();
  mem.set(email, record);
  return { ok: true, user: sanitizeUser(record), storage: 'memory', isNew: true };
}

export function resetAuthMemoryStoreForTests(): void {
  globalForAuthStore.__polarUsersMemory = new Map<string, StoredUserRecord>();
  globalForAuthStore.__polarUsersSeeded = false;
}
