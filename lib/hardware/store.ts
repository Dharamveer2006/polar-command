// SIH26060 Polar Command - Persistent Hardware Telemetry & Command Store
// Uses Upstash Redis automatically when UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
// (or KV_REST_API_URL + KV_REST_API_TOKEN) are configured.
// Falls back to an in-memory store for local development, tests, and pre-provisioning builds.

import { Redis } from '@upstash/redis';
import { CommandPacket, CommandStatus, TelemetryPacket } from './types';
import { StationId } from '@/types';

export type StorageBackend = 'upstash-redis' | 'memory';

export interface GatewayHeartbeat {
  gatewayId: string;
  stationId: StationId;
  firmwareVersion?: string;
  connectionState: 'CONNECTED' | 'DEGRADED' | 'OFFLINE';
  lastPacketAt: string;
  packetsIngestedTotal: number;
}

export interface StoredStationTelemetry {
  storage: StorageBackend;
  gateway: GatewayHeartbeat | null;
  latestByDevice: Record<string, TelemetryPacket>;
  history: TelemetryPacket[];
}

const MAX_HISTORY_PACKETS = 500;
const MAX_COMMAND_HISTORY = 200;

interface MemoryBucket {
  gateway: GatewayHeartbeat | null;
  latestByDevice: Record<string, TelemetryPacket>;
  history: TelemetryPacket[];
  commandQueue: CommandPacket[];
  commandHistory: Record<string, CommandPacket>;
  commandOrder: string[];
}

const globalForStore = globalThis as unknown as {
  __polarHardwareMemoryStore?: Record<string, MemoryBucket>;
};

function getMemoryBucket(stationId: StationId): MemoryBucket {
  if (!globalForStore.__polarHardwareMemoryStore) {
    globalForStore.__polarHardwareMemoryStore = {};
  }
  if (!globalForStore.__polarHardwareMemoryStore[stationId]) {
    globalForStore.__polarHardwareMemoryStore[stationId] = {
      gateway: null,
      latestByDevice: {},
      history: [],
      commandQueue: [],
      commandHistory: {},
      commandOrder: [],
    };
  }
  return globalForStore.__polarHardwareMemoryStore[stationId];
}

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

export function getActiveStorageBackend(): StorageBackend {
  return getRedisClient() ? 'upstash-redis' : 'memory';
}

function keys(stationId: StationId) {
  const prefix = `polar:${stationId}`;
  return {
    latest: `${prefix}:telemetry:latest`,
    history: `${prefix}:telemetry:history`,
    gateway: `${prefix}:gateway`,
    cmdQueue: `${prefix}:commands:queue`,
    cmdMap: `${prefix}:commands:map`,
    cmdOrder: `${prefix}:commands:order`,
  };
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

export async function recordTelemetryBatch(
  stationId: StationId,
  packets: TelemetryPacket[],
  gatewayMeta?: { gatewayId?: string; firmwareVersion?: string }
): Promise<{ storage: StorageBackend; gateway: GatewayHeartbeat }> {
  const now = new Date().toISOString();
  const defaultGatewayId = stationId === 'bharati' ? 'BHR-EDGE-01' : 'MTR-EDGE-01';
  const redis = getRedisClient();

  if (redis) {
    const k = keys(stationId);
    const existingGateway = parseJson<GatewayHeartbeat>(await redis.get(k.gateway));
    const gateway: GatewayHeartbeat = {
      gatewayId: gatewayMeta?.gatewayId || existingGateway?.gatewayId || defaultGatewayId,
      stationId,
      firmwareVersion: gatewayMeta?.firmwareVersion || existingGateway?.firmwareVersion,
      connectionState: 'CONNECTED',
      lastPacketAt: packets[packets.length - 1]?.timestamp || now,
      packetsIngestedTotal: (existingGateway?.packetsIngestedTotal || 0) + packets.length,
    };

    const pipeline = redis.pipeline();
    const latestPatch: Record<string, string> = {};
    for (const pkt of packets) {
      latestPatch[pkt.deviceId] = JSON.stringify(pkt);
      pipeline.lpush(k.history, JSON.stringify(pkt));
    }
    if (Object.keys(latestPatch).length > 0) {
      pipeline.hset(k.latest, latestPatch);
      pipeline.ltrim(k.history, 0, MAX_HISTORY_PACKETS - 1);
    }
    pipeline.set(k.gateway, JSON.stringify(gateway));
    await pipeline.exec();

    return { storage: 'upstash-redis', gateway };
  }

  const bucket = getMemoryBucket(stationId);
  const gateway: GatewayHeartbeat = {
    gatewayId: gatewayMeta?.gatewayId || bucket.gateway?.gatewayId || defaultGatewayId,
    stationId,
    firmwareVersion: gatewayMeta?.firmwareVersion || bucket.gateway?.firmwareVersion,
    connectionState: 'CONNECTED',
    lastPacketAt: packets[packets.length - 1]?.timestamp || now,
    packetsIngestedTotal: (bucket.gateway?.packetsIngestedTotal || 0) + packets.length,
  };
  bucket.gateway = gateway;

  for (const pkt of packets) {
    bucket.latestByDevice[pkt.deviceId] = pkt;
    bucket.history.unshift(pkt);
  }
  if (bucket.history.length > MAX_HISTORY_PACKETS) {
    bucket.history.length = MAX_HISTORY_PACKETS;
  }

  return { storage: 'memory', gateway };
}

export async function getLatestTelemetry(
  stationId: StationId,
  historyLimit: number = 50
): Promise<StoredStationTelemetry> {
  const limit = Math.max(1, Math.min(MAX_HISTORY_PACKETS, historyLimit));
  const redis = getRedisClient();

  if (redis) {
    const k = keys(stationId);
    const [rawGateway, rawLatest, rawHistory] = await Promise.all([
      redis.get(k.gateway),
      redis.hgetall<Record<string, unknown>>(k.latest),
      redis.lrange(k.history, 0, limit - 1),
    ]);

    const latestByDevice: Record<string, TelemetryPacket> = {};
    if (rawLatest && typeof rawLatest === 'object') {
      for (const [deviceId, value] of Object.entries(rawLatest)) {
        const parsed = parseJson<TelemetryPacket>(value);
        if (parsed) latestByDevice[deviceId] = parsed;
      }
    }

    const history: TelemetryPacket[] = [];
    if (Array.isArray(rawHistory)) {
      for (const item of rawHistory) {
        const parsed = parseJson<TelemetryPacket>(item);
        if (parsed) history.push(parsed);
      }
    }

    return {
      storage: 'upstash-redis',
      gateway: parseJson<GatewayHeartbeat>(rawGateway),
      latestByDevice,
      history,
    };
  }

  const bucket = getMemoryBucket(stationId);
  return {
    storage: 'memory',
    gateway: bucket.gateway ? { ...bucket.gateway } : null,
    latestByDevice: { ...bucket.latestByDevice },
    history: bucket.history.slice(0, limit),
  };
}

export async function enqueueCommand(
  stationId: StationId,
  command: CommandPacket
): Promise<{ storage: StorageBackend; command: CommandPacket }> {
  const queued: CommandPacket = { ...command, status: 'QUEUED' };
  const redis = getRedisClient();

  if (redis) {
    const k = keys(stationId);
    const serialized = JSON.stringify(queued);
    const pipeline = redis.pipeline();
    pipeline.rpush(k.cmdQueue, serialized);
    pipeline.hset(k.cmdMap, { [queued.commandId]: serialized });
    pipeline.lpush(k.cmdOrder, queued.commandId);
    pipeline.ltrim(k.cmdOrder, 0, MAX_COMMAND_HISTORY - 1);
    await pipeline.exec();
    return { storage: 'upstash-redis', command: queued };
  }

  const bucket = getMemoryBucket(stationId);
  bucket.commandQueue.push(queued);
  bucket.commandHistory[queued.commandId] = queued;
  bucket.commandOrder.unshift(queued.commandId);
  if (bucket.commandOrder.length > MAX_COMMAND_HISTORY) {
    const evicted = bucket.commandOrder.splice(MAX_COMMAND_HISTORY);
    for (const id of evicted) delete bucket.commandHistory[id];
  }
  return { storage: 'memory', command: queued };
}

export async function popPendingCommands(
  stationId: StationId,
  maxCount: number = 10
): Promise<{ storage: StorageBackend; commands: CommandPacket[] }> {
  const count = Math.max(1, Math.min(50, maxCount));
  const redis = getRedisClient();

  if (redis) {
    const k = keys(stationId);
    const commands: CommandPacket[] = [];
    for (let i = 0; i < count; i++) {
      const raw = await redis.lpop(k.cmdQueue);
      if (raw === null || raw === undefined) break;
      const parsed = parseJson<CommandPacket>(raw);
      if (parsed) {
        const sent: CommandPacket = { ...parsed, status: 'SENT' };
        await redis.hset(k.cmdMap, { [sent.commandId]: JSON.stringify(sent) });
        commands.push(sent);
      }
    }
    return { storage: 'upstash-redis', commands };
  }

  const bucket = getMemoryBucket(stationId);
  const commands: CommandPacket[] = [];
  for (let i = 0; i < count && bucket.commandQueue.length > 0; i++) {
    const next = bucket.commandQueue.shift()!;
    const sent: CommandPacket = { ...next, status: 'SENT' };
    bucket.commandHistory[sent.commandId] = sent;
    commands.push(sent);
  }
  return { storage: 'memory', commands };
}

export async function updateCommandStatus(
  stationId: StationId,
  commandId: string,
  status: CommandStatus,
  failureReason?: string
): Promise<{ storage: StorageBackend; command: CommandPacket | null }> {
  const now = new Date().toISOString();
  const redis = getRedisClient();

  if (redis) {
    const k = keys(stationId);
    const existing = parseJson<CommandPacket>(await redis.hget(k.cmdMap, commandId));
    if (!existing) return { storage: 'upstash-redis', command: null };

    const updated: CommandPacket = {
      ...existing,
      status,
      ...(status === 'ACKNOWLEDGED' ? { acknowledgedAt: now } : {}),
      ...(status === 'EXECUTED' ? { acknowledgedAt: existing.acknowledgedAt || now, executedAt: now } : {}),
      ...(failureReason ? { failureReason } : {}),
    };
    await redis.hset(k.cmdMap, { [commandId]: JSON.stringify(updated) });
    return { storage: 'upstash-redis', command: updated };
  }

  const bucket = getMemoryBucket(stationId);
  const existing = bucket.commandHistory[commandId];
  if (!existing) return { storage: 'memory', command: null };

  const updated: CommandPacket = {
    ...existing,
    status,
    ...(status === 'ACKNOWLEDGED' ? { acknowledgedAt: now } : {}),
    ...(status === 'EXECUTED' ? { acknowledgedAt: existing.acknowledgedAt || now, executedAt: now } : {}),
    ...(failureReason ? { failureReason } : {}),
  };
  bucket.commandHistory[commandId] = updated;
  return { storage: 'memory', command: updated };
}

export async function getCommandHistory(
  stationId: StationId,
  limit: number = 50
): Promise<{ storage: StorageBackend; commands: CommandPacket[] }> {
  const max = Math.max(1, Math.min(MAX_COMMAND_HISTORY, limit));
  const redis = getRedisClient();

  if (redis) {
    const k = keys(stationId);
    const ids = await redis.lrange(k.cmdOrder, 0, max - 1);
    if (!Array.isArray(ids) || ids.length === 0) {
      return { storage: 'upstash-redis', commands: [] };
    }
    const rawValues = await redis.hmget<Record<string, unknown>>(k.cmdMap, ...ids);
    const commands: CommandPacket[] = [];
    for (const id of ids) {
      const parsed = parseJson<CommandPacket>(rawValues?.[id]);
      if (parsed) commands.push(parsed);
    }
    return { storage: 'upstash-redis', commands };
  }

  const bucket = getMemoryBucket(stationId);
  const commands = bucket.commandOrder
    .slice(0, max)
    .map(id => bucket.commandHistory[id])
    .filter((c): c is CommandPacket => Boolean(c));
  return { storage: 'memory', commands };
}

/**
 * Clears in-memory store (intended for unit tests only).
 */
export function resetMemoryStoreForTests(stationId?: StationId): void {
  if (!globalForStore.__polarHardwareMemoryStore) return;
  if (stationId) {
    delete globalForStore.__polarHardwareMemoryStore[stationId];
  } else {
    globalForStore.__polarHardwareMemoryStore = {};
  }
}
