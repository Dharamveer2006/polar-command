import { NextResponse } from 'next/server';
import {
  CommandPacket,
  CommandStatus,
  HardwareCommandType,
} from '@/lib/hardware/types';
import {
  enqueueCommand,
  getCommandHistory,
  popPendingCommands,
  updateCommandStatus,
} from '@/lib/hardware/store';
import { verifyDeviceAuth } from '@/lib/hardware/auth';
import { StationId, UserRole } from '@/types';

const ALLOWED_COMMANDS: HardwareCommandType[] = [
  'START',
  'STOP',
  'RESET_FAULT',
  'ACKNOWLEDGE',
  'ISOLATE',
  'ENTER_SAFE_MODE',
];

const ALLOWED_ACK_STATUSES: CommandStatus[] = ['ACKNOWLEDGED', 'EXECUTED', 'FAILED'];

function parseStationId(raw: string): StationId | null {
  const value = raw.toLowerCase();
  if (value === 'maitri' || value === 'bharati') return value;
  return null;
}

/**
 * GET /api/stations/[id]/commands
 * - ?mode=poll&limit=10  (edge gateway polls queued commands; requires device auth)
 * - ?mode=history&limit=50 (default; returns recent command audit history)
 */
export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const stationId = parseStationId(params.id);
  if (!stationId) {
    return NextResponse.json({ error: 'Station not found. Expected "maitri" or "bharati".' }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('mode') || 'history';
  const limit = Number(searchParams.get('limit') || (mode === 'poll' ? 10 : 50));

  if (mode === 'poll') {
    const auth = verifyDeviceAuth(request);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.statusCode || 401 });
    }
    const { storage, commands } = await popPendingCommands(stationId, Number.isFinite(limit) ? limit : 10);
    return NextResponse.json({
      status: 'success',
      stationId,
      storage,
      commands,
      timestamp: new Date().toISOString(),
    });
  }

  const { storage, commands } = await getCommandHistory(stationId, Number.isFinite(limit) ? limit : 50);
  return NextResponse.json({
    status: 'success',
    stationId,
    storage,
    commands,
    timestamp: new Date().toISOString(),
  });
}

/**
 * POST /api/stations/[id]/commands
 * Supports two actions:
 * - { action: 'enqueue' (default), deviceId, assetId, command, operator?, operatorRole?, parameters? }
 * - { action: 'ack', commandId, status: 'ACKNOWLEDGED' | 'EXECUTED' | 'FAILED', failureReason? }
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

  const action = body?.action || 'enqueue';

  if (action === 'ack') {
    const commandId = typeof body?.commandId === 'string' ? body.commandId.trim() : '';
    const status = body?.status as CommandStatus;
    if (!commandId || !ALLOWED_ACK_STATUSES.includes(status)) {
      return NextResponse.json(
        { error: `Invalid ack payload. Expected commandId and status in ${ALLOWED_ACK_STATUSES.join(', ')}.` },
        { status: 400 }
      );
    }

    const failureReason = typeof body?.failureReason === 'string' ? body.failureReason : undefined;
    const { storage, command } = await updateCommandStatus(stationId, commandId, status, failureReason);
    if (!command) {
      return NextResponse.json({ error: `Command '${commandId}' not found.` }, { status: 404 });
    }
    return NextResponse.json({
      status: 'success',
      storage,
      command,
      timestamp: new Date().toISOString(),
    });
  }

  const deviceId = typeof body?.deviceId === 'string' ? body.deviceId.trim() : '';
  const assetId = typeof body?.assetId === 'string' ? body.assetId.trim() : deviceId;
  const cmdType = body?.command as HardwareCommandType;

  if (!deviceId || !ALLOWED_COMMANDS.includes(cmdType)) {
    return NextResponse.json(
      { error: `Invalid command payload. Expected deviceId and command in ${ALLOWED_COMMANDS.join(', ')}.` },
      { status: 400 }
    );
  }

  const packet: CommandPacket = {
    commandId: typeof body?.commandId === 'string' && body.commandId.trim()
      ? body.commandId.trim()
      : `CMD-${stationId.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`,
    deviceId,
    assetId,
    stationId,
    command: cmdType,
    parameters: body?.parameters && typeof body.parameters === 'object' ? body.parameters : undefined,
    timestamp: new Date().toISOString(),
    operator: typeof body?.operator === 'string' && body.operator.trim() ? body.operator.trim() : 'Edge Operator',
    operatorRole: (typeof body?.operatorRole === 'string' ? body.operatorRole : 'Station Engineer') as UserRole,
    status: 'QUEUED',
  };

  const { storage, command } = await enqueueCommand(stationId, packet);
  return NextResponse.json(
    {
      status: 'queued',
      storage,
      command,
      timestamp: new Date().toISOString(),
    },
    { status: 202 }
  );
}
