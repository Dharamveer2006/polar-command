import { timingSafeEqual } from 'crypto';

export interface DeviceAuthResult {
  authorized: boolean;
  statusCode?: number;
  error?: string;
  mode: 'enforced' | 'dev-open';
}

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Extracts the device API key from Authorization: Bearer <key> or x-device-api-key.
 */
function extractApiKey(request: Request): string | null {
  const headerKey = request.headers.get('x-device-api-key')?.trim();
  if (headerKey) return headerKey;

  const authHeader = request.headers.get('authorization')?.trim();
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  return null;
}

/**
 * Validates incoming hardware gateway / device requests.
 * - Fails closed (503) in Vercel production when HARDWARE_API_KEY is unset.
 * - Allows unauthenticated requests in local development when HARDWARE_API_KEY is unset.
 */
export function verifyDeviceAuth(request: Request): DeviceAuthResult {
  const configuredKey = process.env.HARDWARE_API_KEY?.trim();

  if (!configuredKey) {
    if (process.env.VERCEL_ENV === 'production') {
      return {
        authorized: false,
        statusCode: 503,
        mode: 'enforced',
        error: 'HARDWARE_API_KEY is not configured on the server. Set it in Vercel Project Environment Variables.',
      };
    }
    return { authorized: true, mode: 'dev-open' };
  }

  const providedKey = extractApiKey(request);
  if (!providedKey) {
    return {
      authorized: false,
      statusCode: 401,
      mode: 'enforced',
      error: 'Missing device credentials. Provide Authorization: Bearer <HARDWARE_API_KEY> or x-device-api-key header.',
    };
  }

  if (!safeEquals(providedKey, configuredKey)) {
    return {
      authorized: false,
      statusCode: 403,
      mode: 'enforced',
      error: 'Invalid device API key.',
    };
  }

  return { authorized: true, mode: 'enforced' };
}
