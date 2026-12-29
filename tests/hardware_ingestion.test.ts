import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { POST as postTelemetry, GET as getTelemetry } from '@/app/api/stations/[id]/telemetry/route';
import { POST as postCommand, GET as getCommands } from '@/app/api/stations/[id]/commands/route';
import { resetMemoryStoreForTests } from '@/lib/hardware/store';

const TEST_KEY = 'test-hardware-secret-12345';

describe('Hardware HTTP/REST Ingestion & Command Queue API', () => {
  const originalKey = process.env.HARDWARE_API_KEY;
  const originalVercelEnv = process.env.VERCEL_ENV;

  beforeEach(() => {
    resetMemoryStoreForTests();
    process.env.HARDWARE_API_KEY = TEST_KEY;
    delete process.env.VERCEL_ENV;
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.HARDWARE_API_KEY;
    else process.env.HARDWARE_API_KEY = originalKey;

    if (originalVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = originalVercelEnv;
  });

  it('rejects unauthenticated POST telemetry when HARDWARE_API_KEY is set', async () => {
    const req = new Request('http://localhost:3000/api/stations/bharati/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'BHR-GEN-01-TEMP',
        metric: 'coolant_temperature',
        value: 79.4,
        unit: '°C',
      }),
    });

    const res = await postTelemetry(req, { params: { id: 'bharati' } });
    expect(res.status).toBe(401);
  });

  it('fails closed (503) in Vercel production when HARDWARE_API_KEY is missing', async () => {
    delete process.env.HARDWARE_API_KEY;
    process.env.VERCEL_ENV = 'production';

    const req = new Request('http://localhost:3000/api/stations/bharati/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'BHR-GEN-01-TEMP',
        metric: 'coolant_temperature',
        value: 79.4,
        unit: '°C',
      }),
    });

    const res = await postTelemetry(req, { params: { id: 'bharati' } });
    expect(res.status).toBe(503);
  });

  it('ingests a batch of hardware telemetry packets and surfaces them on GET', async () => {
    const postReq = new Request('http://localhost:3000/api/stations/bharati/telemetry', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_KEY}`,
      },
      body: JSON.stringify({
        gatewayId: 'BHR-EDGE-01',
        firmwareVersion: 'edge-bridge-1.0.0',
        packets: [
          {
            deviceId: 'BHR-GEN-01-TEMP',
            assetId: 'bharati-gen-1',
            metric: 'coolant_temperature',
            value: 81.2,
            unit: '°C',
          },
          {
            deviceId: 'BAD-PACKET',
            metric: 'voltage',
            value: 'not-a-number',
            unit: 'V',
          },
        ],
      }),
    });

    const postRes = await postTelemetry(postReq, { params: { id: 'bharati' } });
    expect(postRes.status).toBe(202);
    const postJson = await postRes.json();
    expect(postJson.acceptedCount).toBe(1);
    expect(postJson.rejectedCount).toBe(1);
    expect(postJson.gateway.gatewayId).toBe('BHR-EDGE-01');

    const getReq = new Request('http://localhost:3000/api/stations/bharati/telemetry?limit=10');
    const getRes = await getTelemetry(getReq, { params: { id: 'bharati' } });
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.status).toBe('success');
    expect(getJson.mode).toBe('live-hardware');
    expect(getJson.storage).toBe('memory');
    expect(getJson.latestByDevice['BHR-GEN-01-TEMP'].value).toBe(81.2);
    expect(getJson.latestByDevice['BHR-GEN-01-TEMP'].source).toBe('REAL SENSOR');
    expect(getJson.series.length).toBe(24);
  });

  it('enqueues, polls, and acknowledges hardware actuator commands', async () => {
    const enqueueReq = new Request('http://localhost:3000/api/stations/maitri/commands', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-device-api-key': TEST_KEY,
      },
      body: JSON.stringify({
        action: 'enqueue',
        deviceId: 'MTR-GEN-02-ACT',
        assetId: 'maitri-gen-2',
        command: 'START',
        operator: 'Station Engineer',
      }),
    });

    const enqueueRes = await postCommand(enqueueReq, { params: { id: 'maitri' } });
    expect(enqueueRes.status).toBe(202);
    const enqueueJson = await enqueueRes.json();
    const commandId = enqueueJson.command.commandId;
    expect(enqueueJson.command.status).toBe('QUEUED');

    const pollReq = new Request('http://localhost:3000/api/stations/maitri/commands?mode=poll&limit=5', {
      method: 'GET',
      headers: { Authorization: `Bearer ${TEST_KEY}` },
    });
    const pollRes = await getCommands(pollReq, { params: { id: 'maitri' } });
    expect(pollRes.status).toBe(200);
    const pollJson = await pollRes.json();
    expect(pollJson.commands.length).toBe(1);
    expect(pollJson.commands[0].commandId).toBe(commandId);
    expect(pollJson.commands[0].status).toBe('SENT');

    const ackReq = new Request('http://localhost:3000/api/stations/maitri/commands', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_KEY}`,
      },
      body: JSON.stringify({
        action: 'ack',
        commandId,
        status: 'EXECUTED',
      }),
    });
    const ackRes = await postCommand(ackReq, { params: { id: 'maitri' } });
    expect(ackRes.status).toBe(200);
    const ackJson = await ackRes.json();
    expect(ackJson.command.status).toBe('EXECUTED');
    expect(ackJson.command.executedAt).toBeTruthy();

    const histReq = new Request('http://localhost:3000/api/stations/maitri/commands?mode=history');
    const histRes = await getCommands(histReq, { params: { id: 'maitri' } });
    const histJson = await histRes.json();
    expect(histJson.commands[0].status).toBe('EXECUTED');
  });
});
