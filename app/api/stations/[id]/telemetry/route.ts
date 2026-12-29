import { NextResponse } from 'next/server';
import { INITIAL_ENVIRONMENT, INITIAL_ENERGY, INITIAL_INFRASTRUCTURE } from '@/mocks/stationData';
import { StationId } from '@/types';
import {
  HardwareProvenance,
  SensorQuality,
  TelemetryPacket,
} from '@/lib/hardware/types';
import { validateTelemetryPacket } from '@/lib/hardware/telemetry';
import { getLatestTelemetry, recordTelemetryBatch } from '@/lib/hardware/store';
import { verifyDeviceAuth } from '@/lib/hardware/auth';

const ALLOWED_QUALITIES: SensorQuality[] = ['GOOD', 'UNCERTAIN', 'BAD', 'DEGRADED', 'FAULT'];
const ALLOWED_SOURCES: HardwareProvenance[] = [
  'REAL SENSOR',
  'SIMULATED SENSOR',
  'PUBLIC OBSERVATION',
  'DERIVED',
  'FORECAST',
  'DEMO FAULT',
];

function parseStationId(raw: string): StationId | null {
  const value = raw.toLowerCase();
  if (value === 'maitri' || value === 'bharati') return value;
  return null;
}

function normalizePacket(
  stationId: StationId,
  raw: any,
  fallbackSeq: number
): { packet?: TelemetryPacket; error?: string } {
  if (!raw || typeof raw !== 'object') {
    return { error: 'Packet must be a JSON object.' };
  }

  const deviceId = typeof raw.deviceId === 'string' ? raw.deviceId.trim() : '';
  const metric = typeof raw.metric === 'string' ? raw.metric.trim() : '';
  const unit = typeof raw.unit === 'string' ? raw.unit.trim() : '';
  const value = typeof raw.value === 'number' ? raw.value : Number(raw.value);

  if (!deviceId) return { error: 'Missing required field "deviceId".' };
  if (!metric) return { error: `Packet for "${deviceId}" missing required field "metric".` };
  if (!unit) return { error: `Packet for "${deviceId}" missing required field "unit".` };
  if (!Number.isFinite(value)) return { error: `Packet for "${deviceId}" has non-numeric "value".` };

  const quality: SensorQuality = ALLOWED_QUALITIES.includes(raw.quality) ? raw.quality : 'GOOD';
  const source: HardwareProvenance = ALLOWED_SOURCES.includes(raw.source) ? raw.source : 'REAL SENSOR';
  const timestamp =
    typeof raw.timestamp === 'string' && !Number.isNaN(Date.parse(raw.timestamp))
      ? new Date(raw.timestamp).toISOString()
      : new Date().toISOString();

  const packet: TelemetryPacket = {
    deviceId,
    assetId: typeof raw.assetId === 'string' && raw.assetId.trim() ? raw.assetId.trim() : deviceId,
    stationId,
    timestamp,
    metric,
    value,
    unit,
    quality,
    source,
    sequenceNumber:
      typeof raw.sequenceNumber === 'number' && Number.isFinite(raw.sequenceNumber)
        ? Math.floor(raw.sequenceNumber)
        : fallbackSeq,
  };

  return { packet };
}

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const stationId = parseStationId(params.id);

  if (!stationId) {
    return NextResponse.json({ error: 'Station not found.' }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const limitParam = Number(searchParams.get('limit') || 50);
  const historyLimit = Number.isFinite(limitParam) ? limitParam : 50;

  const baseEnv = INITIAL_ENVIRONMENT[stationId];
  const baseEnergy = INITIAL_ENERGY[stationId];
  const baseInfra = INITIAL_INFRASTRUCTURE[stationId];

  // Generate 24-point baseline historical telemetry series (e.g. 24 hours)
  const history = Array.from({ length: 24 }).map((_, i) => {
    const timeOffsetHours = 23 - i;
    const date = new Date(Date.now() - timeOffsetHours * 3600 * 1000);
    const noise = Math.sin(i * 0.5) * 1.5;

    return {
      timestamp: date.toISOString(),
      hour: date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      temperatureC: Number((baseEnv.temperatureC + noise).toFixed(1)),
      windKmh: Math.round(baseEnv.windKmh + Math.cos(i * 0.4) * 6),
      pressureHpa: Math.round(baseEnv.pressureHpa + Math.sin(i * 0.3) * 3),
      generationKw: baseEnergy.generationKw,
      demandKw: Math.round(baseEnergy.demandKw + noise * 5),
      heatingLoadKw: Math.round(baseEnergy.heatingLoadKw + noise * 4),
      batterySoc: Math.max(20, Math.min(100, Math.round(baseEnergy.batterySoc - (i * 0.2)))),
      fuelLitres: Math.round(baseEnergy.fuelLitres - (i * 18)),
    };
  });

  const live = await getLatestTelemetry(stationId, historyLimit);
  const hasLiveData = Object.keys(live.latestByDevice).length > 0;

  return NextResponse.json({
    status: 'success',
    stationId,
    window: '24h',
    mode: hasLiveData ? 'live-hardware' : 'simulated-fallback',
    storage: live.storage,
    gateway: live.gateway,
    latestByDevice: live.latestByDevice,
    liveHistory: live.history,
    current: {
      environment: baseEnv,
      energy: baseEnergy,
      infrastructure: baseInfra,
    },
    series: history,
    timestamp: new Date().toISOString(),
  });
}

/**
 * POST /api/stations/[id]/telemetry
 * Accepts live hardware readings from an ESP32, Raspberry Pi, or industrial edge bridge.
 * Body may be either a single TelemetryPacket or:
 * { gatewayId?: string, firmwareVersion?: string, packets: TelemetryPacket[] }
 */
export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const stationId = parseStationId(params.id);
  if (!stationId) {
    return NextResponse.json({ error: 'Station not found. Expected "maitri" or "bharati".' }, { status: 404 });
  }

  const auth = verifyDeviceAuth(request);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.statusCode || 401 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const rawPackets: any[] = Array.isArray(body?.packets)
    ? body.packets
    : Array.isArray(body)
      ? body
      : [body];

  if (rawPackets.length === 0) {
    return NextResponse.json({ error: 'No telemetry packets provided.' }, { status: 400 });
  }

  if (rawPackets.length > 200) {
    return NextResponse.json({ error: 'Batch size exceeds limit of 200 packets.' }, { status: 400 });
  }

  const accepted: TelemetryPacket[] = [];
  const rejected: Array<{ index: number; reason: string }> = [];
  const warnings: Array<{ deviceId: string; reason: string; quality: SensorQuality }> = [];

  rawPackets.forEach((raw, index) => {
    const normalized = normalizePacket(stationId, raw, index + 1);
    if (!normalized.packet) {
      rejected.push({ index, reason: normalized.error || 'Invalid telemetry packet.' });
      return;
    }

    const validation = validateTelemetryPacket(normalized.packet);
    if (validation.anomalyReason) {
      warnings.push({
        deviceId: normalized.packet.deviceId,
        reason: validation.anomalyReason,
        quality: validation.quality,
      });
    }

    accepted.push({
      ...normalized.packet,
      quality: validation.quality,
    });
  });

  if (accepted.length === 0) {
    return NextResponse.json(
      {
        status: 'rejected',
        acceptedCount: 0,
        rejectedCount: rejected.length,
        rejected,
      },
      { status: 400 }
    );
  }

  const gatewayMeta = {
    gatewayId: typeof body?.gatewayId === 'string' && body.gatewayId.trim() ? body.gatewayId.trim() : undefined,
    firmwareVersion:
      typeof body?.firmwareVersion === 'string' && body.firmwareVersion.trim()
        ? body.firmwareVersion.trim()
        : undefined,
  };

  const { storage, gateway } = await recordTelemetryBatch(stationId, accepted, gatewayMeta);

  return NextResponse.json(
    {
      status: 'accepted',
      stationId,
      storage,
      authMode: auth.mode,
      acceptedCount: accepted.length,
      rejectedCount: rejected.length,
      rejected,
      warnings,
      gateway,
      timestamp: new Date().toISOString(),
    },
    { status: 202 }
  );
}
